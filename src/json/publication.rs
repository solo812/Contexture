use crate::store::Store;
use crate::{
    model::{Scope, validate_scope_key},
    store::{Result, StoreError},
};
use rmcp::schemars;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Approval {
    id: String,
    version: i64,
    revision: i64,
    customer_key: String,
    title: String,
    summary: String,
    production_evidence: String,
    enabled: bool,
    reason: String,
    destination: Option<Scope>,
}

pub async fn policy(
    pool: &Store,
    scope: Scope,
    id: String,
    destination: Option<String>,
) -> Result<Value> {
    if destination
        .is_some_and(|v| v != format!("{}/{}/{}", scope.repo, scope.worktree, scope.product))
    {
        return Err(StoreError::Invalid("choose the bound workspace".into()));
    }
    pool.with(&scope, |d| Ok(d.private["publication"][id].clone()))
}
pub async fn approve(pool: &Store, scope: Scope, input: Approval) -> Result<Value> {
    if validate_scope_key(&input.customer_key).is_err()
        || ![&input.customer_key, &input.title, &input.summary]
            .into_iter()
            .all(|value| crate::studio::guide::plain(value))
        || [
            &input.title,
            &input.summary,
            &input.production_evidence,
            &input.reason,
        ]
        .iter()
        .any(|s| s.trim().is_empty() || s.len() > 4000)
    {
        return Err(StoreError::Invalid(
            "provide customer wording, a customer key, production evidence and a review reason"
                .into(),
        ));
    }

    if input.destination.as_ref().is_some_and(|s| s != &scope) {
        return Err(StoreError::Invalid(
            "cross-workspace publication requires a separate transfer".into(),
        ));
    }
    pool.with(&scope,|d|{
        let record=d.record(&input.id)?;
        if record["version"]!=input.version||!matches!(record["kind"].as_str(),Some("operation"|"feature"|"business-rule"))||
           d.private["publication"][&input.id]["revision"].as_i64().unwrap_or(0)!=input.revision{return Err(StoreError::Conflict("reload the eligible record"))}
        if d.private["publication"].as_object().into_iter().flatten().any(|(k,r)|k!=&input.id&&r["customer_key"]==input.customer_key){return Err(StoreError::Conflict("duplicate key"))}
        let digest=crate::model::hash(serde_json::to_vec(record)?);
        d.private["publication"][&input.id]=json!({"revision":input.revision+1,"customer_key":input.customer_key,"title":input.title,"summary":input.summary,"enabled":input.enabled,"production_evidence":input.production_evidence,"reason":input.reason,"record_version":input.version,"digest":digest});
        Ok(json!({"revision":input.revision+1}))
    })
}
#[derive(Default, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(default, deny_unknown_fields)]
pub struct CustomerLookup {
    pub key: Option<String>,
    pub query: Option<String>,
}

pub async fn customer(pool: &Store, scope: &Scope, input: CustomerLookup) -> Result<Value> {
    pool.with(scope,|d|{
        let mut rows=vec![];
        for (id,r) in d.private["publication"].as_object().into_iter().flatten(){
            if r["enabled"]==true&&input.key.as_ref().is_none_or(|k|r["customer_key"]==*k)&&
                input.query.as_ref().is_none_or(|q|["title","summary"].iter().any(|field|
                    r[*field].as_str().is_some_and(|text|text.to_lowercase().contains(&q.to_lowercase()))))&&
                crate::studio::guide::visible(d,id,r){
                rows.push(json!({"key":r["customer_key"],"title":r["title"],"summary":r["summary"],"product":scope.product,"related":[]}));
            }
        }
        rows.truncate(30);
        Ok(json!({"records":rows}))
    })
}
