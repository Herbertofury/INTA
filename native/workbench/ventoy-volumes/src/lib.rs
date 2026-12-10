//! One-shot, read-only discovery of existing Ventoy USB targets.

#[cfg(windows)]
mod windows;

#[cfg(windows)]
pub use windows::{Candidate, candidates};
