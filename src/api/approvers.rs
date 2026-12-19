//! A person's approval passcode derives a signing key. The passcode and the
//! key are never stored. Git keeps the public half, so the pre-edit hook, the
//! staged check and the release audit can each verify a decision offline.
//! A request header, a state file or a commit cannot stand in for the passcode.
use super::{ApiError, ApiResult, App, validated};
use crate::{
    model::{Scope, hash},
    store::{StoreError, now},
};
use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
};
use ed25519_dalek::{Signer, SigningKey, VerifyingKey};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

const FORMAT: &str = "contexture-approvers/1";
const ROUNDS: u32 = 600_000;

#[derive(Clone, Deserialize, Serialize)]
pub(crate) struct Approver {
    pub name: String,
    salt: String,
    iterations: u32,
    pub key: String,
    added_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    sponsor: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    signature: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Register {
    format: String,
    approvers: Vec<Approver>,
}

pub(super) struct Signing {
    pub name: String,
    pub key: String,
    secret: SigningKey,
}

fn refused(code: &'static str, message: &str) -> ApiError {
    ApiError(StatusCode::FORBIDDEN, code, message.into())
}
fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
fn unhex<const N: usize>(text: &str) -> Option<[u8; N]> {
    if text.len() != N * 2 || !text.is_ascii() {
        return None;
    }
    let mut out = [0; N];
    for (i, byte) in out.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&text[i * 2..i * 2 + 2], 16).ok()?;
    }
    Some(out)
}

// The label keeps a signature made for one purpose from being replayed as another.
fn message(label: &str, value: &Value) -> Result<Vec<u8>, StoreError> {
    Ok(format!("{label}\n{}", hash(serde_json::to_vec(value)?)).into_bytes())
}

impl Signing {
    pub fn sign(&self, label: &str, value: &Value) -> Result<String, StoreError> {
        Ok(hex(&self.secret.sign(&message(label, value)?).to_bytes()))
    }
}

fn derive(passcode: &str, salt: &[u8], iterations: u32) -> SigningKey {
    let mut seed = [0; 32];
    pbkdf2::pbkdf2_hmac::<sha2::Sha256>(passcode.as_bytes(), salt, iterations, &mut seed);
    SigningKey::from_bytes(&seed)
}

fn load(app: &App) -> Result<Vec<Approver>, ApiError> {
    let Some(value) = app.pool.approvers()? else {
        return Ok(vec![]);
    };
    let register: Register = serde_json::from_value(value).map_err(StoreError::from)?;
    let mut names = std::collections::BTreeSet::new();
    if register.format != FORMAT
        || register.approvers.iter().any(|a| {
            !names.insert(a.name.to_lowercase())
                || a.iterations < ROUNDS
                || a.iterations > ROUNDS * 20
                || unhex::<16>(&a.salt).is_none()
                || unhex::<32>(&a.key).is_none_or(|k| VerifyingKey::from_bytes(&k).is_err())
        })
    {
        return Err(refused(
            "approvers_invalid",
            "Restore contexture/approvers.json from Git before deciding.",
        ));
    }
    Ok(register.approvers)
}

pub(super) fn names(app: &App) -> Result<Vec<String>, ApiError> {
    Ok(load(app)?.into_iter().map(|a| a.name).collect())
}

pub(super) async fn unlock(app: &App, name: &str, passcode: String) -> Result<Signing, ApiError> {
    let list = load(app)?;
    if list.is_empty() {
        return Err(refused(
            "approver_setup",
            "Set an approval passcode in the portal before deciding.",
        ));
    }
    let wrong = || {
        refused(
            "approver_required",
            "That name and passcode don't match an approver.",
        )
    };
    let found = list
        .into_iter()
        .find(|a| a.name == name.trim())
        .ok_or_else(wrong)?;
    let salt = unhex::<16>(&found.salt).ok_or_else(wrong)?;
    // Deliberately slow. Keep it off the async workers and outside the store lock.
    let secret = tokio::task::spawn_blocking(move || derive(&passcode, &salt, found.iterations))
        .await
        .map_err(|_| {
            refused(
                "approver_required",
                "The passcode check stopped. Try again.",
            )
        })?;
    if hex(secret.verifying_key().as_bytes()) != found.key {
        return Err(wrong());
    }
    Ok(Signing {
        name: found.name,
        key: found.key,
        secret,
    })
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Enrol {
    name: String,
    passcode: String,
    #[serde(default)]
    sponsor: Option<String>,
    #[serde(default)]
    sponsor_passcode: Option<String>,
}

// The first approver starts the register. Everyone after that needs the
// passcode of someone already on it.
pub(super) async fn enrol(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    headers: axum::http::HeaderMap,
    Json(input): Json<Enrol>,
) -> ApiResult<Value> {
    super::protection::portal_only(&app, &headers)?;
    let scope = validated(scope)?;
    let name = input.name.trim().to_owned();
    if name.is_empty() || name.len() > 120 || name.chars().any(char::is_control) {
        return Err(StoreError::Invalid("Give the approver's name.".into()).into());
    }
    if !(12..=200).contains(&input.passcode.chars().count()) {
        return Err(StoreError::Invalid("Use a passcode of 12 to 200 characters.".into()).into());
    }
    let mut approvers = load(&app)?;
    if approvers
        .iter()
        .any(|a| a.name.to_lowercase() == name.to_lowercase())
    {
        return Err(StoreError::Conflict("that approver already exists").into());
    }
    let sponsor = if approvers.is_empty() {
        None
    } else {
        Some(
            unlock(
                &app,
                input.sponsor.as_deref().unwrap_or_default(),
                input.sponsor_passcode.unwrap_or_default(),
            )
            .await?,
        )
    };
    let mut salt = [0u8; 16];
    getrandom::fill(&mut salt)
        .map_err(|_| refused("approver_setup", "No secure random source is available."))?;
    let passcode = input.passcode;
    let secret = tokio::task::spawn_blocking(move || derive(&passcode, &salt, ROUNDS))
        .await
        .map_err(|_| refused("approver_setup", "Setup stopped. Try again."))?;
    let mut entry = Approver {
        name,
        salt: hex(&salt),
        iterations: ROUNDS,
        key: hex(secret.verifying_key().as_bytes()),
        added_at: now(),
        sponsor: sponsor.as_ref().map(|s| s.name.clone()),
        signature: None,
    };
    if let Some(sponsor) = sponsor {
        entry.signature = Some(sponsor.sign(
            "contexture-approver/1",
            &json!({"repo":scope.repo,"approver":serde_json::to_value(&entry).map_err(StoreError::from)?}),
        )?);
    }
    let count = approvers.len();
    approvers.push(entry);
    let names = approvers.iter().map(|a| a.name.clone()).collect::<Vec<_>>();
    let register = Register {
        format: FORMAT.into(),
        approvers,
    };
    app.pool.save_approvers(
        &serde_json::to_value(register).map_err(StoreError::from)?,
        count,
    )?;
    Ok(Json(json!({"approvers":names})))
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::Signature;

    #[test]
    fn only_the_passcode_produces_a_verifiable_signature() {
        let secret = derive("correct horse battery", &[7; 16], 1000);
        let signing = Signing {
            name: "A".into(),
            key: hex(secret.verifying_key().as_bytes()),
            secret,
        };
        let value = json!({"b":1,"a":"x"});
        let signature = signing.sign("contexture-approval/1", &value).unwrap();
        let key = VerifyingKey::from_bytes(&unhex(&signing.key).unwrap()).unwrap();
        let check = |label: &str, value: &Value| {
            key.verify_strict(
                &message(label, value).unwrap(),
                &Signature::from_bytes(&unhex(&signature).unwrap()),
            )
            .is_ok()
        };
        assert!(check("contexture-approval/1", &value));
        assert!(!check("contexture-grant/1", &value));
        assert!(!check("contexture-approval/1", &json!({"b":2,"a":"x"})));
        assert_ne!(
            derive("correct horse batterz", &[7; 16], 1000).verifying_key(),
            key
        );
    }
}
