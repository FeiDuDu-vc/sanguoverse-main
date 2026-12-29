# Hongtu Unity tests

The source is kept deliberately small so it can be compiled by Unity 6.3's Test Runner later:

- `Hongtu > Validate Workbook-derived JSON` (Editor menu) validates the bridge data.
- `HongtuDataStore.Validate(out string)` is also callable from EditMode tests.
- Web-side regression remains authoritative until an Editor is available: the last web run validated all generated images, 40 tiles, 7 terrains, 5 factions, 15 heroes, 35 unit stacks and the full start→town→battle→claim loop.

No compiled Unity test has been claimed: this environment did not have Unity Editor installed at first.
