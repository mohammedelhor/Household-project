"""The explicit administrative path for correcting `item_events`.

The table is append-only in the database itself (see the migration
c4d8f2a61b73). The only way to change or delete an event is to say so, inside
the transaction that does it:

    with Session(engine) as session:
        allow_event_correction(session)         # valid until this transaction ends
        session.execute(delete(ItemEvent)...)
        session.commit()

Use it for test cleanup and synthetic data, or for a reviewed manual
correction. Normal application code must NEVER call it: a wrong event is
fixed by appending a new one.

IMPORTANT: this flag is NOT authorization. It only tells the trigger "this
change is deliberate". Who is ALLOWED to change events is decided by database
privileges: the API role (`app_runtime`) has only SELECT and INSERT on
item_events, so even with the flag on its UPDATE/DELETE is refused. Only the
owner role (tests, the synthetic generator, a reviewed manual fix) can use it.
"""

from sqlalchemy import text
from sqlalchemy.orm import Session

FLAG = "household.allow_event_correction"


def allow_event_correction(session: Session) -> None:
    """Turn the flag on for the CURRENT transaction only (PostgreSQL).

    `set_config(..., true)` is the transaction-local form of SET: when the
    transaction commits or rolls back the flag is gone, so it cannot be left
    on by accident. Other databases (the SQLite used by unit tests) have no
    such trigger and need nothing.
    """
    if session.get_bind().dialect.name == "postgresql":
        session.execute(text("SELECT set_config(:flag, 'on', true)"), {"flag": FLAG})


# ---------------------------------------------------------------------------
# Finding events that changed nothing (a reviewed, manual correction)
# ---------------------------------------------------------------------------
#
# Before the row lock in services/shopping_lists.py, several identical requests
# that arrived within milliseconds each wrote an event (4 'purchased' for one
# purchase). The data-quality gate then quarantines the WHOLE item, so its real
# purchases are lost to the suggestions too. These helpers find the surplus
# events so a person can review them and, only then, delete them.
#
# The rules are the same ones data_engineering/transform.py::evaluate_item
# applies, so "redundant" here means exactly "the pipeline would reject the
# history because of this event". Order is (occurred_at, id), like the pipeline.


def find_redundant_events(events) -> tuple[list[int], list[int]]:
    """Return (ids to delete, items left alone because they need a human).

    `events` are rows of (id, item_id, event_type, occurred_at).

    An event is redundant when it changes nothing about the item:
      'purchased' while already purchased, 'reverted' while not purchased,
      'archived' after 'archived'.
    An item is touched ONLY if removing those events leaves a history the
    pipeline accepts. Anything stranger (history not starting with 'added',
    a second 'added', any event after 'archived' other than another
    'archived') is reported and left exactly as it is: a reviewed correction
    must never guess.
    """
    by_item: dict[int, list] = {}
    for event in events:
        by_item.setdefault(event[1], []).append(event)

    to_delete: list[int] = []
    needs_a_human: list[int] = []

    for item_id, item_events in sorted(by_item.items()):
        item_events.sort(key=lambda e: (e[3], e[0]))        # time, then id

        bought = archived = False
        redundant: list[int] = []
        clear = item_events[0][2] == "added"                  # must start with 'added'

        for position, (event_id, _item, kind, _when) in enumerate(item_events):
            if position == 0:
                continue
            if archived:
                if kind == "archived":
                    redundant.append(event_id)
                else:
                    clear = False                             # something after the end
                continue
            if kind == "added":
                clear = False                                 # a second 'added'
            elif kind == "purchased":
                if bought:
                    redundant.append(event_id)
                bought = True
            elif kind == "reverted":
                if not bought:
                    redundant.append(event_id)
                bought = False
            elif kind == "archived":
                archived = True

        if not clear:
            needs_a_human.append(item_id)
        else:
            to_delete.extend(redundant)

    return sorted(to_delete), needs_a_human