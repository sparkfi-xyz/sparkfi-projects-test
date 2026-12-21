# SparkFi test environment updates

> Historical test evidence only. The current Studio uses HuFu Wallet. The UniSat flow described below has been retired.

Captured in English on 19 December 2026 through the internal test gateway, build 5b224e4b7b07. These screenshots document the test deployment only. Public DNS was unavailable. No wallet was connected and no transaction was signed during capture.

## Studio application access

We removed the masked application recovery code field and disabled the old lookup. A UniSat login signature grants read-only access for 15 minutes. Submitting or revising an application requires a separate signature.

`https://studio-t.sparkfi.xyz/#/studio/applications`

![Studio application access](applications.png)

## Test environment and scope

The dashboard identifies Spark Regtest and FullOn Testnet. The banner warns visitors to use test assets only and never send real funds. The security guide is visible before wallet connection.

`https://studio-t.sparkfi.xyz/#/studio/overview`

![Test environment and scope](overview.png)

## Independent project identity

We chose the SparkFi name because we intend to build on Spark, a Bitcoin Layer 2 network. SparkFi is independent and has no affiliation with or endorsement from the Spark team.

`https://test.sparkfi.xyz/#/about`

![Independent project identity](about.png)

## Wallet and signing guidance

Login requests no payment. The guide distinguishes identity messages from transactions that can move assets. A separate issuance tool uses a dedicated password for a local test wallet file.

`https://studio-t.sparkfi.xyz/#/studio/security`

![Wallet and signing guidance](security.png)

## Public data and local storage

The policy describes browser preferences, public keys and signatures, GitHub publication of application details and the persistence of blockchain records.

`https://studio-t.sparkfi.xyz/#/studio/privacy`

![Public data and local storage](privacy.png)

## Terms and test asset risks

The terms explain the limits of project review, the possibility of test network resets and the risks of irreversible transactions.

`https://studio-t.sparkfi.xyz/#/studio/terms`

![Terms and test asset risks](terms.png)
