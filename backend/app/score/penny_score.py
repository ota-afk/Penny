"""Memory score: half-life, strength and nudge priority (Coder B, Tier 1).

The three functions are copied word for word from the plan (docs/data-score.md, Overview p.8).
Change them only if the plan changes; tests/test_score.py checks the demo numbers.
"""

MULT = {"free": 2.0, "cued": 1.2, "miss": 0.5}
H_MIN, H_MAX = 0.5, 60.0

def update_half_life(h, result):
    """After a face card: free, cued or miss."""
    return min(H_MAX, max(H_MIN, h * MULT[result]))

def strength(h, days_since_exposure):
    """Chance Grandpa names this person with no hint (0 to 1)."""
    return 2 ** (-max(0.0, days_since_exposure) / h)

def priority(s, days_since_call):
    """Who Penny should nudge next (0 to 1)."""
    return 0.6 * (1 - s) + 0.4 * min(max(0.0, days_since_call) / 14, 1)


def family_label(s: float) -> str:
    """Words the family sees instead of numbers (docs/family.md label table)."""
    if s >= 0.7:
        return "Knows you well"
    if s >= 0.4:
        return "Could use a call"
    return "Needs a call soon"


# The plan's worked example, kept under __main__ so importing this file prints nothing.
if __name__ == "__main__":
    h = update_half_life(2.67, "miss")      # 1.33
    s = strength(h, 3)                      # 0.21
    print(priority(s, 12))                  # 0.82
