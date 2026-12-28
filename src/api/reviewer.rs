//! Who decides, as Git knows them. The plugin reads `git config user.email` for
//! the checkout and passes it with a review. Nobody enrols and nothing is signed.
use crate::store::{Result, StoreError::Invalid};
use serde::{Deserialize, Serialize};

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Person {
    pub email: String,
    #[serde(default)]
    pub name: Option<String>,
}

impl Person {
    pub fn check(&self) -> Result<()> {
        let email = self.email.trim();
        let parts = email.split('@').collect::<Vec<_>>();
        if email.len() > 254
            || parts.len() != 2
            || parts.iter().any(|p| p.is_empty())
            || email.chars().any(|c| c.is_control() || c.is_whitespace())
            || self.name.as_ref().is_some_and(|n| n.len() > 200 || n.chars().any(char::is_control))
        {
            return Err(Invalid("Give the Git user email of the person deciding.".into()));
        }
        Ok(())
    }
    /// The name when Git has one, otherwise the email.
    pub fn called(&self) -> String {
        let name = self.name.as_deref().unwrap_or_default().trim();
        if name.is_empty() { self.email.trim() } else { name }.to_owned()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_reviewer_is_a_git_email_and_a_name_when_known() {
        let person = |email: &str, name: Option<&str>| Person { email: email.into(), name: name.map(str::to_owned) };
        assert!(person("pat@example.com", None).check().is_ok());
        assert!(person("41+pat@users.noreply.github.com", Some("Pat")).check().is_ok());
        for bad in ["", "pat", "@example.com", "pat@", "a b@example.com", "a@b@c", "a@b\nc"] {
            assert!(person(bad, None).check().is_err(), "{bad}");
        }
        assert_eq!(person("pat@example.com", Some(" ")).called(), "pat@example.com");
        assert_eq!(person("pat@example.com", Some("Pat")).called(), "Pat");
    }
}
