//! Case-local defensive evidence accounting. This crate neither acquires evidence
//! nor runs a detector; callers supply already validated, sealed receipts.

#![forbid(unsafe_code)]

use std::collections::{BTreeMap, BTreeSet};

/// A SHA-256 digest computed on the exact bytes or an adapter-approved,
/// domain-separated canonical identity. The index does not compute identities.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Digest(pub [u8; 32]);

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum InputKind {
    File,
    WindowsEvent,
}

/// Only an adapter that can establish identity across two collections can
/// supply this. The scope must include the original device and source identity,
/// not the filename of an export or a temporary local collection path.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct VerifiedInput {
    pub kind: InputKind,
    pub origin: Digest,
    pub content: Digest,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Signal {
    /// Receipt-local ID, retained whether or not equivalence can be established.
    pub local_id: u64,
    /// Domain-separated digest of reviewed rule origin/identity/revision.
    /// Two wrappers may use one digest only with proven rule equivalence.
    pub equivalent_rule: Option<Digest>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Outcome {
    Complete(Vec<Signal>),
    Partial(Vec<Signal>),
    Unavailable,
    Unreadable,
    Failed,
    Cancelled,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Assessment {
    FindingsInScannedInput,
    NoMatchInScannedInput,
    IncompleteWithFindings,
    NotFullyAssessed,
}

impl Outcome {
    pub fn assessment(&self) -> Assessment {
        match self {
            Self::Complete(hits) if hits.is_empty() => Assessment::NoMatchInScannedInput,
            Self::Complete(_) => Assessment::FindingsInScannedInput,
            Self::Partial(hits) if !hits.is_empty() => Assessment::IncompleteWithFindings,
            _ => Assessment::NotFullyAssessed,
        }
    }

    fn signals(&self) -> &[Signal] {
        match self {
            Self::Complete(hits) | Self::Partial(hits) => hits,
            _ => &[],
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Receipt {
    pub case: Digest,
    pub id: Digest,
    pub engine_build: Digest,
    pub loaded_rules: Option<Digest>,
    pub original_report: Digest,
    pub input: Option<VerifiedInput>,
    pub outcome: Outcome,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Observation {
    Equivalent { input: VerifiedInput, rule: Digest },
    Unmerged { receipt: Digest, local_id: u64 },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ingest {
    Recorded,
    AlreadyRecorded,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Reject {
    WrongCase,
    ReceiptIdConflict,
    RepeatedLocalId,
}

pub struct EvidenceIndex {
    case: Digest,
    receipts: BTreeMap<Digest, Receipt>,
    observations: BTreeMap<Observation, BTreeSet<Digest>>,
}

impl EvidenceIndex {
    pub fn new(case: Digest) -> Self {
        Self {
            case,
            receipts: BTreeMap::new(),
            observations: BTreeMap::new(),
        }
    }

    pub fn ingest(&mut self, receipt: Receipt) -> Result<Ingest, Reject> {
        if receipt.case != self.case {
            return Err(Reject::WrongCase);
        }
        if let Some(known) = self.receipts.get(&receipt.id) {
            return if *known == receipt {
                Ok(Ingest::AlreadyRecorded)
            } else {
                Err(Reject::ReceiptIdConflict)
            };
        }
        let mut ids = BTreeSet::new();
        let mut observations = BTreeSet::new();
        for signal in receipt.outcome.signals() {
            if !ids.insert(signal.local_id) {
                return Err(Reject::RepeatedLocalId);
            }
            // Even with a mapped rule, an unpinned rule-set receipt is not
            // sufficient to claim independence or equivalence.
            let key = match (receipt.input, signal.equivalent_rule, receipt.loaded_rules) {
                (Some(input), Some(rule), Some(_)) => Observation::Equivalent { input, rule },
                _ => Observation::Unmerged {
                    receipt: receipt.id,
                    local_id: signal.local_id,
                },
            };
            observations.insert(key);
        }
        for key in observations {
            self.observations.entry(key).or_default().insert(receipt.id);
        }
        self.receipts.insert(receipt.id, receipt);
        Ok(Ingest::Recorded)
    }

    pub fn receipts(&self) -> impl ExactSizeIterator<Item = &Receipt> {
        self.receipts.values()
    }

    /// Grouped receipts are provenance, not independent votes or a risk score.
    /// Unmerged observations must not be presented as corroboration.
    pub fn observations(&self) -> impl ExactSizeIterator<Item = (&Observation, &BTreeSet<Digest>)> {
        self.observations.iter()
    }
}
