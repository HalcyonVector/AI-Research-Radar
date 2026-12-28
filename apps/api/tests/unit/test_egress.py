from src.utils.egress import MAX_SAMPLED_ROWS, EgressMeter, result_bytes


class FakeResult:
    """Stands in for a psycopg result whose every value is the same bytes."""

    def __init__(self, rows: int, columns: int, value: bytes | None):
        self.ntuples, self.nfields, self.value = rows, columns, value

    def get_value(self, _row, _column):
        return self.value


def test_counts_values_and_headers():
    # 2 rows of 7 bytes, plus 3 columns of 4 header bytes and 5 value bytes each
    assert result_bytes(FakeResult(2, 3, b"hello")) == 2 * (7 + 3 * (4 + 5))


def test_nulls_and_empty_results():
    assert result_bytes(FakeResult(1, 1, None)) == 11
    assert result_bytes(FakeResult(0, 4, b"x")) == 0
    assert result_bytes(None) == 0


def test_sampling_keeps_the_total_for_even_rows():
    rows = MAX_SAMPLED_ROWS * 5 + 3
    assert result_bytes(FakeResult(rows, 1, b"12345678")) == rows * 19


def test_summary():
    meter = EgressMeter()
    meter.bytes, meter.queries = 3 * 1024 * 1024, 7
    assert meter.summary() == "read 3.00MB from Postgres in 7 queries"
