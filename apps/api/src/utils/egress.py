"""Count the bytes each job reads from Postgres.

Supabase's free tier allows 5.5GB of egress per billing cycle and blocks the
project once that is spent, which happened three cycles running. Its dashboard
shows only a daily total, so every job prints its own share in the Actions log.

The count covers the result rows, which is nearly all of the traffic. It leaves
out TLS and the short acknowledgements that writes get back.
"""

from sqlalchemy import event
from sqlalchemy.engine import Engine

# Postgres sends 7 bytes ahead of each row and 4 ahead of each value.
ROW_HEADER = 7
VALUE_HEADER = 4
# Measuring every value of a big result is slow, so long results are sampled.
MAX_SAMPLED_ROWS = 1000


def result_bytes(result) -> int:
    """Approximate wire size of one psycopg result (exact up to MAX_SAMPLED_ROWS rows)."""
    if result is None or not result.ntuples:
        return 0
    rows, columns = result.ntuples, result.nfields
    step = max(1, rows // MAX_SAMPLED_ROWS)
    sampled = range(0, rows, step)
    values = sum(len(result.get_value(row, column) or b"") for row in sampled for column in range(columns))
    per_row = values / len(sampled) + ROW_HEADER + VALUE_HEADER * columns
    return round(per_row * rows)


class EgressMeter:
    """Adds up the results of every query an engine runs."""

    def __init__(self) -> None:
        self.bytes = 0
        self.queries = 0

    def attach(self, engine: Engine) -> "EgressMeter":
        event.listen(engine, "after_cursor_execute", self._record)
        return self

    def _record(self, _conn, cursor, _statement, _parameters, _context, _executemany) -> None:
        self.queries += 1
        self.bytes += result_bytes(getattr(cursor, "pgresult", None))

    def summary(self) -> str:
        return f"read {self.bytes / 1024 / 1024:.2f}MB from Postgres in {self.queries} queries"
