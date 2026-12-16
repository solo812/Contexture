//! A provider reporting its own schedule is independent from a product author
//! declaring a desired schedule. Neither action grants scheduling authority.
use super::*;
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Observation {
    job: String,
    version: i64,
    provider: String,
    external_id: String,
    occurrence: String,
    observed_at: String,
    evidence: String,
    kind: String,
    status: String,
}
pub(crate) fn valid(s: &str) -> bool {
    (1..=128).contains(&s.len())
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))
}
pub fn ingest(pool: &Store, s: Scope, input: Observation) -> Result<Value> {
    let time = input
        .observed_at
        .parse::<jiff::Timestamp>()
        .map_err(|_| Invalid("invalid observation timestamp".into()))?;
    if time > jiff::Timestamp::now()
        || ![
            &input.provider,
            &input.external_id,
            &input.occurrence,
            &input.evidence,
        ]
        .into_iter()
        .all(|v| valid(v))
        || !matches!(
            (input.kind.as_str(), input.status.as_str()),
            ("sync", "matched" | "drift" | "unavailable")
                | ("run", "succeeded" | "failed" | "paused" | "pending")
        )
    {
        return Err(Invalid(
            "provide a valid provider identity, evidence key, occurrence, kind and status".into(),
        ));
    }
    pool.with(&s, |d| {
        let id = &input.job;
        let row = d.record(id)?;
        let k = hash(serde_json::to_vec(&(
            &s,
            id,
            &input.provider,
            &input.external_id,
            &input.kind,
            &input.occurrence,
        ))?);
        let value = serde_json::to_value(&input)?;
        if !d.private["observations"][id][&k].is_null() {
            if d.private["observations"][id][&k] != value {
                return Err(Conflict("different observation for that occurrence"));
            }
            return Ok(json!({"receipt":k}));
        }
        if row["kind"] != "job"
            || !studio::active(row)
            || row["version"] != input.version
            || row["fields"]["Provider"] != input.provider
            || row["fields"]["External ID"] != input.external_id
        {
            return Err(Conflict(
                "check the current job version and provider binding",
            ));
        }
        d.private["observations"][id][&k] = value;
        Ok(json!({"receipt":k}))
    })
}

pub(super) fn list(d: &Data, owner: bool) -> Vec<Value> {
    let jobs = d
        .records
        .values()
        .filter(|r| r["kind"] == "job" && studio::active(r) && (owner || studio::readable(r)));
    let mut result = Vec::new();
    for r in jobs.take(50) {
        let f = &r["fields"];
        let id = r["id"].as_str().unwrap_or_default();
        let mut logs = d.private["observations"][id]
            .as_object()
            .into_iter()
            .flat_map(|a| a.values())
            .collect::<Vec<_>>();
        logs.sort_by_cached_key(|v| {
            let timestamp = v["observed_at"]
                .as_str()
                .and_then(|s| s.parse::<jiff::Timestamp>().ok());
            std::cmp::Reverse(timestamp)
        });
        let item = |v: &&Value| {
            let current = v["version"] == r["version"]
                && v["provider"] == f["Provider"]
                && v["external_id"] == f["External ID"];
            json!({
                "observed_at":v["observed_at"], "status":v["status"],
                "evidence":v["evidence"], "current":current
            })
        };
        let sync = logs.iter().find(|v| v["kind"] == "sync").map(item);
        let runs = logs
            .iter()
            .filter(|v| v["kind"] == "run")
            .take(12)
            .map(item)
            .collect::<Vec<_>>();
        result.push(json!({
            "id":id, "title":r["title"], "version":r["version"], "schedule":f["Schedule"],
            "timezone":f.get("Time zone").unwrap_or(&f["Timezone"]), "enabled":f["Enabled"],
            "provider":f["Provider"], "sync":sync, "runs":runs
        }));
    }
    result
}
