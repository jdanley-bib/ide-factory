## ADDED Requirements

### Requirement: Watchdog acknowledgement clears stall status
When a `watchdog.acked` event is recorded for a run session at or after its latest activity timestamp, `idefactory watchdog scan` SHALL treat that stall as acknowledged and SHALL NOT list the session again unless new activity is followed by another stall exceeding the threshold.

#### Scenario: Acknowledged stall does not repeat
- **WHEN** a stalled session is acknowledged with `idefactory watchdog ack`
- **THEN** `idefactory watchdog scan` omits that session while no new stall has occurred
