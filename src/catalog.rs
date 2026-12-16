use std::collections::BTreeSet;

use anyhow::{Result, ensure};
use serde::{Deserialize, Serialize};

use crate::model::{Draft, ChangeCommit, Evidence, Kind, safe_path};

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Publish {
    pub inventory_id: i64,
    pub reason: String,
    pub catalog: CatalogInput,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct CatalogInput {
    pub nodes: Vec<NodeInput>,
    pub edges: Vec<Edge>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct NodeInput {
    pub kind: Kind,
    pub key: String,
    pub title: String,
    pub summary: String,
    pub evidence: Vec<Evidence>,
    pub domain: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub audiences: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub roles: Vec<String>,
    pub outcome: Option<String>,
    pub availability: Option<Availability>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub change_commit: Option<ChangeCommit>,
    #[serde(default)]
    pub entry_paths: Vec<EntryPath>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Availability {
    Local,
    Production,
    Conditional,
    Staging,
    Unknown,
}

#[derive(Debug, Default, Deserialize, Serialize)]
pub struct Metadata {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub domain: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub audiences: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub roles: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub outcome: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub availability: Option<Availability>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub entry_paths: Vec<EntryPath>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct EntryPath {
    pub key: String,
    pub title: String,
    pub summary: String,
    pub steps: Vec<EntryStep>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct EntryStep {
    pub title: String,
    pub summary: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub node: Option<NodeRef>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub evidence: Vec<Evidence>,
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct NodeRef {
    pub kind: Kind,
    pub key: String,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Edge {
    pub from: NodeRef,
    pub to: NodeRef,
    pub relation: Relation,
    pub evidence: Vec<Evidence>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Relation {
    HasFeature,
    GovernedBy,
    AppearsOn,
    Calls,
    CoveredBy,
    RelatedTo,
    Uses,
    Supports,
    Documents,
}

impl Relation {
    pub fn key(self) -> &'static str {
        match self {
            Self::HasFeature => "has-feature",
            Self::GovernedBy => "governed-by",
            Self::AppearsOn => "appears-on",
            Self::Calls => "calls",
            Self::CoveredBy => "covered-by",
            Self::RelatedTo => "related-to",
            Self::Uses => "uses",
            Self::Supports => "supports",
            Self::Documents => "documents",
        }
    }

    pub fn labels(self) -> (&'static str, &'static str) {
        match self {
            Self::HasFeature => ("has feature", "belongs to operation"),
            Self::GovernedBy => ("is governed by", "governs"),
            Self::AppearsOn => ("appears on", "shows"),
            Self::Calls => ("calls", "is called by"),
            Self::CoveredBy => ("is covered by", "covers"),
            Self::RelatedTo => ("relates to", "relates to"),
            Self::Uses => ("uses", "is used by"),
            Self::Supports => ("supports", "is supported by"),
            Self::Documents => ("documents", "is documented by"),
        }
    }

    fn allows(self, from: Kind, to: Kind) -> bool {
        use Kind::*;
        match self {
            Self::HasFeature => (from, to) == (BusinessOperation, Feature),
            Self::GovernedBy => {
                matches!(from, BusinessOperation | Feature | Screen | Endpoint)
                    && to == BusinessRule
            }
            Self::AppearsOn => matches!(from, Feature | BusinessOperation) && to == Screen,
            Self::Calls => matches!(from, Screen | Endpoint) && to == Endpoint,
            Self::CoveredBy => {
                matches!(
                    from,
                    BusinessOperation | Feature | BusinessRule | Screen | Endpoint
                ) && to == Test
            }
            Self::RelatedTo => true,
            Self::Uses => {
                matches!(from, BusinessOperation | Feature | Screen)
                    && matches!(to, Feature | Endpoint)
            }
            Self::Supports => (from, to) == (Feature, BusinessOperation),
            Self::Documents => from == Document && to != Document,
        }
    }
}

#[derive(Debug, Serialize)]
pub struct CatalogEdge {
    #[serde(flatten)]
    pub edge: Edge,
    pub label: &'static str,
    pub inverse_label: &'static str,
}

impl From<Edge> for CatalogEdge {
    fn from(edge: Edge) -> Self {
        let (label, inverse_label) = edge.relation.labels();
        Self {
            edge,
            label,
            inverse_label,
        }
    }
}

pub struct ValidatedCatalog {
    pub nodes: Vec<(Draft, Metadata)>,
    pub edges: Vec<Edge>,
}

impl CatalogInput {
    pub fn validate(self, eligible: &BTreeSet<&str>) -> Result<ValidatedCatalog> {
        ensure!(
            (1..=200).contains(&self.nodes.len()) && self.edges.len() <= 500,
            "publish between one and 200 catalog entries and at most 500 relationships"
        );
        let identities: BTreeSet<_> = self
            .nodes
            .iter()
            .map(|node| NodeRef {
                kind: node.kind,
                key: node.key.clone(),
            })
            .collect();
        ensure!(
            identities.len() == self.nodes.len(),
            "catalog entries must be unique by kind and key"
        );
        let mut nodes = Vec::with_capacity(self.nodes.len());
        for node in self.nodes {
            let draft = Draft {
                kind: node.kind,
                key: node.key,
                title: node.title,
                summary: node.summary,
                evidence: node.evidence,
                change_commit: node.change_commit,
            };
            draft.validate()?;
            validate_evidence(&draft.evidence, eligible)?;

            if let Some(domain) = &node.domain {
                validate_text(domain, 100, "domain")?;
            }
            for (name, labels) in [("audience", &node.audiences), ("role", &node.roles)] {
                ensure!(labels.len() <= 64, "too many {name} labels");
                for label in labels {
                    validate_text(label, 100, name)?;
                }
            }
            if let Some(outcome) = &node.outcome {
                validate_text(outcome, 2_000, "outcome")?;
            }
            ensure!(
                node.entry_paths.is_empty() || node.kind == Kind::BusinessOperation,
                "entry paths can only be added to business operations"
            );
            ensure!(
                node.entry_paths.len() <= 8,
                "an operation can have at most eight entry paths"
            );
            let mut paths = BTreeSet::new();
            for path in &node.entry_paths {
                validate_text(&path.key, 64, "entry path key")?;
                ensure!(
                    path.key
                        .bytes()
                        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-'),
                    "entry path keys must use lowercase letters, digits or hyphens"
                );
                ensure!(
                    paths.insert(&path.key),
                    "entry path keys must be unique per operation"
                );
                validate_text(&path.title, 160, "entry path title")?;
                validate_text(&path.summary, 2_000, "entry path summary")?;
                ensure!(
                    (1..=20).contains(&path.steps.len()),
                    "entry paths must contain one to 20 steps"
                );
                for step in &path.steps {
                    validate_text(&step.title, 160, "entry path step title")?;
                    validate_text(&step.summary, 2_000, "entry path step summary")?;
                    if let Some(reference) = &step.node {
                        ensure!(
                            identities.contains(reference),
                            "entry path step links to an unknown catalog entry"
                        );
                    } else {
                        ensure!(
                            !step.evidence.is_empty(),
                            "entry path steps need evidence or a linked entry"
                        );
                    }
                    validate_evidence(&step.evidence, eligible)?;
                }
            }
            let metadata = Metadata {
                domain: node.domain,
                audiences: node.audiences,
                roles: node.roles,
                outcome: node.outcome,
                availability: node.availability,
                entry_paths: node.entry_paths,
            };
            nodes.push((draft, metadata));
        }
        let mut relationships = BTreeSet::new();
        for edge in &self.edges {
            ensure!(
                edge.from != edge.to,
                "relationships must connect two different catalog entries"
            );
            ensure!(
                identities.contains(&edge.from) && identities.contains(&edge.to),
                "relationships must connect entries in the catalog being published"
            );
            ensure!(
                edge.relation.allows(edge.from.kind, edge.to.kind),
                "relationship {} cannot connect {} to {}",
                edge.relation.key(),
                edge.from.kind.key(),
                edge.to.kind.key()
            );
            ensure!(
                relationships.insert((&edge.from, edge.relation, &edge.to)),
                "relationships must be unique by source, direction and target"
            );
            ensure!(
                !edge.evidence.is_empty(),
                "each relationship needs supporting evidence"
            );
            validate_evidence(&edge.evidence, eligible)?;
        }
        Ok(ValidatedCatalog {
            nodes,
            edges: self.edges,
        })
    }
}

fn validate_text(value: &str, max: usize, field: &str) -> Result<()> {
    ensure!(
        !value.trim().is_empty() && value.len() <= max && !value.chars().any(char::is_control),
        "invalid {field}"
    );
    Ok(())
}

fn validate_evidence(evidence: &[Evidence], eligible: &BTreeSet<&str>) -> Result<()> {
    ensure!(
        evidence.len() <= 8,
        "each entry, step or relationship can cite at most eight sources"
    );
    for source in evidence {
        ensure!(
            safe_path(&source.path) && eligible.contains(source.path.as_str()),
            "evidence path {} is not eligible in the active inventory",
            source.path
        );
        ensure!(source.line != Some(0), "evidence lines must start at one");
        if let Some(anchor) = &source.anchor {
            validate_text(anchor, 240, "evidence anchor")?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn sample_catalog() -> Value {
        json!({
            "nodes": [
                {
                    "kind": "business-operation", "key": "search", "title": "Search flights",
                    "summary": "Find an itinerary between two airports.",
                    "domain": "Flight shopping", "audiences": ["Customers"], "roles": ["Traveler"],
                    "outcome": "A traveler sees a list of flights.",
                    "availability": "local",
                    "evidence": [{"path": "app.js", "line": 2}],
                    "entry_paths": [
                        {
                            "key": "home-search", "title": "Home search",
                            "summary": "Choose a destination from the home screen.",
                            "steps": [
                                {"title": "Enter airports", "summary": "Complete the search form.",
                                 "evidence": [{"path": "app.js", "line": 8}]},
                                {"title": "See flights", "summary": "Open the results screen.",
                                 "node": {"kind": "screen", "key": "results"}}
                            ]
                        }
                    ]
                },
                {
                    "kind": "screen", "key": "results", "title": "Flight results",
                    "summary": "Shows available flights.", "evidence": [{"path": "app.js", "line": 21}]
                }
            ],
            "edges": [{
                "from": {"kind": "business-operation", "key": "search"},
                "to": {"kind": "screen", "key": "results"},
                "relation": "appears-on", "evidence": [{"path": "app.js", "line": 13}]
            }]
        })
    }

    #[test]
    fn validates_ordered_steps_and_typed_relationships() -> Result<()> {
        let eligible = BTreeSet::from(["app.js"]);
        let catalog =
            serde_json::from_value::<CatalogInput>(sample_catalog())?.validate(&eligible)?;
        let operation = &catalog.nodes[0].1;
        assert_eq!(operation.roles, ["Traveler"]);
        assert_eq!(operation.audiences, ["Customers"]);
        assert!(catalog.nodes[1].1.roles.is_empty());
        let mut invalid = sample_catalog();
        invalid["nodes"][0]["roles"] = json!([" "]);
        assert!(serde_json::from_value::<CatalogInput>(invalid)?.validate(&eligible).is_err());
        assert_eq!(operation.entry_paths[0].steps[0].title, "Enter airports");
        assert_eq!(operation.entry_paths[0].steps[1].title, "See flights");
        assert_eq!(catalog.edges[0].relation.labels(), ("appears on", "shows"));
        Ok(())
    }

    #[test]
    fn rejects_missing_sources_and_invalid_relationship_kinds() -> Result<()> {
        let eligible = BTreeSet::from(["app.js"]);
        let mut missing = sample_catalog();
        missing["nodes"][0]["entry_paths"][0]["steps"][0]["evidence"][0]["path"] =
            json!("other.js");
        assert!(
            serde_json::from_value::<CatalogInput>(missing)?
                .validate(&eligible)
                .is_err()
        );
        let mut wrong_kind = sample_catalog();
        wrong_kind["edges"][0]["relation"] = json!("governed-by");
        assert!(
            serde_json::from_value::<CatalogInput>(wrong_kind)?
                .validate(&eligible)
                .is_err()
        );
        Ok(())
    }
}
