"""find_redundant_events on the REAL duplicate pattern seen in the dev database.

Items 132, 134 and 136 are copied from the actual event log: the same tap
recorded several times within milliseconds (ids are NOT in time order, which is
why the pipeline sorts by time and then id).
"""
from datetime import datetime, timezone

from backend.app.db.event_admin import find_redundant_events


def at(day: int, hms: str, micro: int):
    h, m, s = map(int, hms.split(":"))
    return datetime(2026, 11, day, h, m, s, micro, tzinfo=timezone.utc)


DEV_LOG = [
    # item 132: archived twice, 3 ms apart (id 54 happened first)
    (51, 132, "added", at(8, "13:09:54", 756362)), (52, 132, "purchased", at(8, "13:12:36", 462119)),
    (53, 132, "archived", at(8, "13:12:40", 227545)), (54, 132, "archived", at(8, "13:12:40", 224173)),
    # item 134: five 'reverted' within 14 ms after one real revert
    (57, 134, "added", at(10, "15:56:33", 831112)), (59, 134, "purchased", at(12, "13:50:03", 328689)),
    (67, 134, "reverted", at(15, "09:45:39", 52036)), (68, 134, "purchased", at(15, "09:45:44", 624482)),
    (69, 134, "reverted", at(15, "09:46:18", 408388)), (70, 134, "reverted", at(15, "09:46:18", 410542)),
    (71, 134, "reverted", at(15, "09:46:18", 413008)), (72, 134, "reverted", at(15, "09:46:18", 399772)),
    (73, 134, "reverted", at(15, "09:46:18", 407403)), (76, 134, "archived", at(15, "18:24:56", 188073)),
    # item 136: four 'purchased' within 12 ms after one real purchase
    (61, 136, "added", at(15, "09:44:46", 435250)), (62, 136, "purchased", at(15, "09:45:10", 204884)),
    (63, 136, "purchased", at(15, "09:45:10", 204449)), (64, 136, "purchased", at(15, "09:45:10", 212355)),
    (65, 136, "purchased", at(15, "09:45:10", 200969)),
    # item 133: a clean history that must not be touched
    (55, 133, "added", at(10, "15:56:14", 341069)), (56, 133, "purchased", at(10, "15:56:21", 586701)),
    (66, 133, "reverted", at(15, "09:45:17", 385492)), (75, 133, "archived", at(15, "18:24:20", 419276)),
]


def test_finds_only_the_surplus_events_and_keeps_the_earliest_of_each_burst():
    ids, needs_a_human = find_redundant_events(DEV_LOG)
    # kept: 54 (earliest archive), 72 (earliest revert), 65 (earliest purchase)
    assert ids == [53, 62, 63, 64, 69, 70, 71, 73]
    assert needs_a_human == []


def test_an_item_with_something_stranger_is_left_alone_even_if_it_has_duplicates():
    odd = [
        (1, 9, "added", at(1, "10:00:00", 0)), (2, 9, "purchased", at(1, "10:00:01", 0)),
        (3, 9, "purchased", at(1, "10:00:01", 5)),             # a duplicate...
        (4, 9, "archived", at(1, "11:00:00", 0)),
        (5, 9, "purchased", at(1, "12:00:00", 0)),             # ...but also an event AFTER the end
    ]
    ids, needs_a_human = find_redundant_events(odd)
    assert ids == []
    assert needs_a_human == [9]


def test_history_that_does_not_start_with_added_is_left_alone():
    ids, needs_a_human = find_redundant_events([(1, 5, "purchased", at(1, "10:00:00", 0))])
    assert (ids, needs_a_human) == ([], [5])


def test_a_clean_log_has_nothing_to_remove():
    ids, needs_a_human = find_redundant_events([e for e in DEV_LOG if e[1] == 133])
    assert (ids, needs_a_human) == ([], [])