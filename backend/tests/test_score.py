"""The score rule reproduces the plan's demo numbers (docs/data-score.md)."""
from app.score.penny_score import H_MAX, H_MIN, priority, strength, update_half_life


def test_theo_priority_is_082():
    h = update_half_life(2.67, "miss")
    assert round(priority(strength(h, 3), 12), 2) == 0.82


def test_maya_priority_is_044():
    h = update_half_life(1.67, "cued")
    assert round(priority(strength(h, 2), 5), 2) == 0.44


def test_sam_priority_is_002():
    h = update_half_life(4, "free")
    assert round(priority(strength(h, 0.2), 0.2), 2) == 0.02


def test_half_life_stays_between_05_and_60():
    assert update_half_life(0.6, "miss") == H_MIN == 0.5
    assert update_half_life(50, "free") == H_MAX == 60.0
