use inta_security_evidence::{
    Assessment, Digest, EvidenceIndex, Ingest, InputKind, Observation, Outcome, Receipt, Reject,
    Signal, VerifiedInput,
};

fn digest(byte: u8) -> Digest {
    Digest([byte; 32])
}

fn receipt(id: u8, engine: u8, kind: InputKind, origin: u8, event_or_file: u8) -> Receipt {
    Receipt {
        case: digest(1),
        id: digest(id),
        engine_build: digest(engine),
        loaded_rules: Some(digest(engine + 10)),
        original_report: digest(id + 20),
        input: Some(VerifiedInput {
            kind,
            origin: digest(origin),
            content: digest(event_or_file),
        }),
        outcome: Outcome::Complete(vec![Signal {
            local_id: 1,
            equivalent_rule: Some(digest(77)),
        }]),
    }
}

#[test]
fn two_file_wrappers_retain_two_runs_but_one_observation() {
    let mut index = EvidenceIndex::new(digest(1));
    let direct = receipt(2, 18, InputKind::File, 42, 51);
    let other_wrapper = receipt(3, 19, InputKind::File, 42, 51);
    assert_eq!(index.ingest(direct.clone()), Ok(Ingest::Recorded));
    assert_eq!(index.ingest(other_wrapper), Ok(Ingest::Recorded));
    assert_eq!(index.ingest(direct), Ok(Ingest::AlreadyRecorded));
    assert_eq!(index.receipts().len(), 2);
    assert_eq!(index.observations().len(), 1);
    let (key, ids) = index.observations().next().unwrap();
    assert!(matches!(key, Observation::Equivalent { .. }));
    assert_eq!(
        ids.iter().copied().collect::<Vec<_>>(),
        [digest(2), digest(3)]
    );
}

#[test]
fn equivalent_event_reexports_merge_but_other_origins_and_records_do_not() {
    let mut index = EvidenceIndex::new(digest(1));
    for (id, engine, origin, event) in [
        (2, 18, 40, 50),
        (3, 19, 40, 50), // Same event through an alternate export/engine.
        (4, 19, 41, 50), // A separate source can reuse the same record identity.
        (5, 19, 40, 52), // Same origin, distinct event identity.
    ] {
        index
            .ingest(receipt(id, engine, InputKind::WindowsEvent, origin, event))
            .unwrap();
    }
    assert_eq!(index.receipts().len(), 4);
    assert_eq!(index.observations().len(), 3);
}

#[test]
fn changed_rule_and_unverified_matches_are_retained_separately() {
    let mut index = EvidenceIndex::new(digest(1));
    let mut items = (2..=5)
        .map(|id| receipt(id, 18, InputKind::File, 42, 51))
        .collect::<Vec<_>>();
    items[1].outcome = Outcome::Complete(vec![Signal {
        local_id: 1,
        equivalent_rule: Some(digest(78)),
    }]);
    items[2].loaded_rules = None;
    items[3].input = None;
    for item in items {
        index.ingest(item).unwrap();
    }
    assert_eq!(index.observations().len(), 4);
    assert_eq!(
        index
            .observations()
            .filter(|(key, _)| matches!(key, Observation::Unmerged { .. }))
            .count(),
        2
    );
}

#[test]
fn clean_scan_missing_input_and_partial_coverage_are_not_confused() {
    let hit = Signal {
        local_id: 1,
        equivalent_rule: None,
    };
    assert_eq!(
        Outcome::Complete(vec![]).assessment(),
        Assessment::NoMatchInScannedInput
    );
    assert_eq!(
        Outcome::Complete(vec![hit]).assessment(),
        Assessment::FindingsInScannedInput
    );
    assert_eq!(
        Outcome::Partial(vec![hit]).assessment(),
        Assessment::IncompleteWithFindings
    );
    for run in [
        Outcome::Partial(vec![]),
        Outcome::Unavailable,
        Outcome::Unreadable,
        Outcome::Failed,
        Outcome::Cancelled,
    ] {
        assert_eq!(run.assessment(), Assessment::NotFullyAssessed);
    }
}

#[test]
fn inconsistent_or_cross_case_receipts_are_rejected_without_partial_updates() {
    let mut index = EvidenceIndex::new(digest(1));
    let valid = receipt(2, 18, InputKind::File, 42, 51);
    let mut wrong_case = receipt(3, 18, InputKind::File, 42, 51);
    wrong_case.case = digest(91);
    assert_eq!(index.ingest(wrong_case), Err(Reject::WrongCase));
    let mut repeated = receipt(3, 18, InputKind::File, 42, 51);
    let hit = Signal {
        local_id: 5,
        equivalent_rule: None,
    };
    repeated.outcome = Outcome::Partial(vec![hit, hit]);
    assert_eq!(index.ingest(repeated), Err(Reject::RepeatedLocalId));
    assert_eq!(index.receipts().len(), 0);
    assert_eq!(index.observations().len(), 0);
    index.ingest(valid.clone()).unwrap();
    let mut conflicting = valid;
    conflicting.original_report = digest(90);
    assert_eq!(index.ingest(conflicting), Err(Reject::ReceiptIdConflict));
    assert_eq!(index.receipts().len(), 1);
    assert_eq!(index.observations().len(), 1);
}

#[test]
fn missing_and_completed_no_match_receipts_are_kept_without_findings() {
    let mut index = EvidenceIndex::new(digest(1));
    for (id, outcome) in [
        (2, Outcome::Complete(vec![])),
        (3, Outcome::Unavailable),
        (4, Outcome::Unreadable),
        (5, Outcome::Cancelled),
    ] {
        let mut run = receipt(id, 18, InputKind::File, 42, 51);
        run.outcome = outcome;
        index.ingest(run).unwrap();
    }
    assert_eq!(index.observations().len(), 0);
    assert_eq!(
        index
            .receipts()
            .map(|r| r.outcome.assessment())
            .collect::<Vec<_>>(),
        [
            Assessment::NoMatchInScannedInput,
            Assessment::NotFullyAssessed,
            Assessment::NotFullyAssessed,
            Assessment::NotFullyAssessed,
        ]
    );
}

#[test]
fn a_rule_with_no_verified_equivalence_is_not_an_independent_vote() {
    let mut index = EvidenceIndex::new(digest(1));
    let mut run = receipt(2, 18, InputKind::WindowsEvent, 42, 51);
    run.outcome = Outcome::Partial(vec![Signal {
        local_id: 77,
        equivalent_rule: None,
    }]);
    assert_eq!(index.ingest(run), Ok(Ingest::Recorded));
    assert_eq!(
        index.receipts().next().unwrap().outcome.assessment(),
        Assessment::IncompleteWithFindings
    );
    assert_eq!(
        index.observations().next().unwrap().0,
        &Observation::Unmerged {
            receipt: digest(2),
            local_id: 77
        }
    );
}
