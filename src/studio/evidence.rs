//! Test authoring maps assertions. Only an authenticated runner supplies observations.
use super::*;

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Criterion {
    key: String,
    then: String,
    level: String,
    #[serde(default)]
    rule: String,
    #[serde(default)]
    setup: String,
    #[serde(default)]
    assertion: String,
    #[serde(default)]
    path: String,
    #[serde(default)]
    line: u32,
    #[serde(default)]
    end: u32,
}

fn criteria(record: &Value) -> Result<Vec<Criterion>> {
    let list: Vec<Criterion> = serde_json::from_str(field(record, "Criteria"))
        .map_err(|_| Invalid("Define the expected outcomes as a criteria list.".into()))?;
    let mut keys = BTreeSet::new();
    if list.is_empty()
        || list.len() > 50
        || list.iter().any(|c| {
            !key(&c.key)
                || !keys.insert(&c.key)
                || c.then.trim().is_empty()
                || !matches!(c.level.as_str(), "Unit" | "Integration" | "Browser")
        })
    {
        return Err(Invalid(
            "Give each outcome a distinct key, Then and test level (up to 50).".into(),
        ));
    }
    Ok(list)
}

fn has_assertion(d: &Data, c: &Criterion) -> bool {
    !c.setup.trim().is_empty()
        && !c.assertion.trim().is_empty()
        && c.line > 0
        && c.end >= c.line
        && c.end - c.line < 500
        && d.inventory.files.iter().any(|f| f.path == c.path)
}

pub(super) fn validate(d: &Data, record: &Value) -> Result<()> {
    required(record, &["Given", "When"])?;
    for c in criteria(record)? {
        if !c.rule.is_empty()
            && !(links(record).any(|id| id == c.rule)
                && d.records
                    .get(&c.rule)
                    .is_some_and(|r| current(r) && is_rule(r)))
        {
            return Err(Invalid(format!(
                "Choose a linked active rule for {}.",
                c.key
            )));
        }
        if !c.path.is_empty() && !d.inventory.files.iter().any(|f| f.path == c.path) {
            return Err(Invalid(format!(
                "Choose an indexed relative path for {}.",
                c.key
            )));
        }
        if !c.assertion.trim().is_empty() && !has_assertion(d, &c) {
            return Err(Invalid(format!(
                "Include setup, an indexed path and start and end lines with {}.",
                c.key
            )));
        }
    }
    Ok(())
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Run {
    id: String,
    test: String,
    version: i64,
    fingerprint: String,
    revision: String,
    suite: String,
    input: String,
    environment: String,
    observed_at: String,
    evidence: String,
    results: Vec<Observation>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Observation {
    criterion: String,
    status: String,
    actual: String,
}

// Bind both the authored scenario and its applicable sources. Unrelated edits
// to the handbook don't invalidate a run. A source inventory change does.
fn basis(d: &Data, test: &Value) -> String {
    hash(
        serde_json::to_vec(&(
            &d.status.scope,
            &d.status.fingerprint,
            &d.meta["revision"],
            test,
            dependencies(d, test),
        ))
        .unwrap(),
    )
}

fn timely(observed: &str, received: jiff::Timestamp) -> bool {
    observed
        .parse::<jiff::Timestamp>()
        .is_ok_and(|ts| ts <= received)
}

pub async fn ingest(pool: &Store, scope: Scope, runner: String, run: Run) -> Result<Value> {
    pool.with(&scope, |d|{
        if !key(&run.id) || [&runner,&run.input,&run.suite,&run.environment,&run.evidence].iter().any(|v|v.trim().is_empty()||v.len()>400)
        || !timely(&run.observed_at, jiff::Timestamp::now()) || run.results.is_empty() || run.results.len()>50 {
            return Err(Invalid("Provide run ID, runner, suite, environment, input and evidence references, a non-future observation time and bounded results.".into()))
        }
        let digest=hash(serde_json::to_vec(&(&scope,&runner,&run))?);
        let index=hash(serde_json::to_vec(&(&runner,&run.id))?);
        let prior=&d.private["studio"]["runs"][&index];
        if !prior.is_null(){
            if prior["digest"]!=digest{return Err(Conflict("Run identifier already belongs to another report."))}
            return Ok(json!({"id":run.id,"digest":digest}))
        }
        let test=d.record(&run.test)?;
        if test["kind"]!="test" || !current(test)
            || links(test).any(|i| !d.records.get(i).is_some_and(current))
            || test["version"]!=run.version || run.revision!=d.meta["revision"]
            || run.fingerprint!=d.status.fingerprint || stale(d,test) {
            return Err(Conflict("Refresh the scenario, linked decisions and source snapshot before reporting a run."))
        }
        let list=criteria(test)?;
        let mut seen=BTreeSet::new();
        for r in &run.results{
            if !seen.insert(&r.criterion) || r.actual.trim().is_empty() || r.actual.len()>2000 ||
                !matches!(r.status.as_str(),"passed"|"failed"|"skipped"|"inconclusive")
                || !list.iter().any(|c| c.key==r.criterion && has_assertion(d,c)) {
                return Err(Invalid("Supply one observed result per mapped assertion. An unverified criterion cannot receive a result.".into()))
            }
        }
        let proof=basis(d,test);
        d.private["studio"]["runs"][&index]=json!({"digest":digest,"runner":runner,"at":now(),"basis":proof,"report":run});
        guide::suspend_changed(d);
        Ok(json!({"id":run.id,"digest":digest}))
    })
}

pub(super) fn runs<'a>(d: &'a Data, test: &Value) -> Vec<&'a Value> {
    let mut rows: Vec<_> = d.private["studio"]["runs"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(_, v)| v)
        .filter(|r| r["report"]["test"] == test["id"])
        .collect();
    rows.sort_by(|a, b| text(&b["at"]).cmp(text(&a["at"])));
    rows
}

pub(super) fn outcomes(d: &Data, test: &Value) -> Vec<Value> {
    if test["generated"] == true && test["fields"]["Test analysis"].is_string() {
        let f = &test["fields"];
        return vec![json!({
            "id":test["id"], "title":test["title"], "criterion":"source", "level":"Unknown",
            "then":test["summary"], "status":"unverified", "mapped":false,
            "scenario":f["Scenario"], "expectations":f["Expected outcomes"], "location":f["Source location"],
            "failure":f["Failure means"], "limits":f["Limits"], "execution":f["Execution"]
        })];
    }
    let proof = basis(d, test);
    // Only receipts with a verifiable observation time can establish a result.
    let reports: Vec<_> = runs(d, test)
        .into_iter()
        .filter(|report| {
            text(&report["at"])
                .parse::<jiff::Timestamp>()
                .is_ok_and(|received| timely(text(&report["report"]["observed_at"]), received))
        })
        .collect();
    let outdated = stale(d, test)
        || !current(test)
        || links(test).any(|i| !d.records.get(i).is_some_and(current));
    let rules: Vec<_> = links(test)
        .filter(|i| d.records.get(*i).is_some_and(is_rule))
        .collect();
    let Ok(items) = criteria(test) else {
        return vec![
            json!({"id":test["id"],"title":test["title"],"criterion":"unmapped","then":test["summary"],"level":"Unknown","status":"missing","mapped":false}),
        ];
    };
    items.into_iter().map(|c|{
        let mut observed=BTreeSet::new();
        let mut last_failure=None;
        let mut previous=false;
        for report in &reports{
            let rows=report["report"]["results"].as_array().into_iter().flatten();
            for row in rows.filter(|r|r["criterion"]==c.key){
                if row["status"]=="failed" && last_failure.is_none(){last_failure=Some(&report["report"]["id"])}
                if report["basis"]==proof {observed.insert(text(&row["status"]));}else{previous=true;}
            }
        }
        // Cases linked to multiple rules require a per-criterion mapping.
        let rule = if c.rule.is_empty() {
            match rules.as_slice() { [only] => Some(*only), _ => None }
        } else {
            rules.iter().copied().find(|i| *i == c.rule)
        };
        let mapped=has_assertion(d,&c) && !outdated;
        let status=if outdated || (observed.is_empty() && previous) {"stale"}
        else if !mapped {"missing"}
        else if observed.len()>1 {"conflict"}
        else {observed.first().copied().unwrap_or("not run")};
        json!({"id":test["id"],"title":test["title"],"criterion":c.key,"then":c.then,"level":c.level,"status":status,"mapped":mapped,"rule":rule,"last_failure":last_failure})
    }).collect()
}

pub(super) fn scoped_outcomes(d: &Data, test: &Value, target: Option<&Value>) -> Vec<Value> {
    let mut items = outcomes(d, test);
    let Some(target) = target else {
        return items;
    };
    if is_rule(target) || target["kind"] == "feature" && !applies(test, target) {
        items.retain_mut(|item| {
            if let Some(rule) = item["rule"].as_str() {
                return if is_rule(target) {
                    target["id"] == rule
                } else {
                    d.records
                        .get(rule)
                        .is_some_and(|r| current(r) && applies(r, target))
                };
            }
            // An observed case without a specific binding isn't a pass for
            // every rule or every feature reachable through those rules.
            item["mapped"] = json!(false);
            if item["status"] != "stale" && item["status"] != "unverified" {
                item["status"] = json!("missing");
            }
            item["last_failure"] = Value::Null;
            true
        });
    }
    items
}

pub fn evidence(d: &Data, id: &str) -> Vec<Value> {
    for_reader(d, id, true)
}

pub fn for_reader(d: &Data, id: &str, owner: bool) -> Vec<Value> {
    let Some(target) = d.records.get(id) else {
        return vec![];
    };
    if !permitted(d, target, owner) || !current(target) {
        return vec![];
    }
    d.records
        .values()
        .filter(|t| {
            t["kind"] == "test"
                && current(t)
                && permitted(d, t, owner)
                && (t["id"] == id
                    || applies(t, target)
                    || target["kind"] == "feature"
                        && links(t).filter_map(|i| d.records.get(i)).any(|r| {
                            is_rule(r) && current(r) && permitted(d, r, owner) && applies(r, target)
                        }))
        })
        .flat_map(|t| scoped_outcomes(d, t, Some(target)))
        .collect()
}
