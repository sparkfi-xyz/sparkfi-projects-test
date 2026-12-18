# SparkFi test registry

Only for [Studio on test.sparkfi.xyz](https://test.sparkfi.xyz/#/studio/apply). All applications and test records are public. Use synthetic data only. No issuance, assets or production listings.

Adapted from sparkfi-xyz/sparkfi-projects at 604c5a3. A maintainer applies the approved label after checking the issue. Actions creates a review PR and verifies its snapshot. A maintainer merges the PR into this repository's main branch. The registry branch publishes registry.json for the test DApp only. No connection to the production review board or its credentials.

## Test review board

[Private review board](https://github.com/orgs/sparkfi-xyz/projects/2) · [Intake workflow](https://github.com/sparkfi-xyz/sparkfi-projects-test/actions/workflows/intake.yml)

Application intake runs only on main in this test repository. It checks the organization, board number, title, private visibility and Issue origin before writing. Use the dedicated TEST_REGISTRY_PROJECT_TOKEN Actions secret with public repository read access and organization Projects read/write. Never share production secrets. The token permission is organization-wide. Restrict changes to trusted workflow and script maintainers.

Run Application intake with input `all` for idempotent field and view setup and backfill, or an Issue number to resync one card. Daily reconciliation runs at 02:21 UTC. The automation reads back the fields after writing. Assignees, decisions and edits update status. Labels are approved, changes-requested and rejected. The approved label triggers a review PR. Only merging the verified record changes status to Registered. Moving a card does not publish a project. Priority defaults to Normal. Reviewer priority and Risk Level are preserved and remain outside the public index.

Missing credentials fail the intake workflow before any private write. A successful validation alone does not confirm synchronization. Check the intake log for a readback confirmation per application. After provisioning the dedicated secret, dispatch `all` to reconcile existing test issues.

## Studio submissions

The test Studio service files public applications with a receipt footer. Verify ownership separately. The GitHub service account is not the applicant. The footer is for reconciliation, never proof of ownership. All normal review steps apply.

To ask for corrections, remove any earlier approval and close any stale PR. Leave a public comment beginning with `Studio:` and apply `changes-requested`. Only comments by users with current repository write access are displayed in Studio. The applicant uses the original private management code to submit a revision. The service updates the same Issue and clears the correction label. Verify the latest version before applying `approved`. Keep internal notes and risk ratings off the public Issue.
