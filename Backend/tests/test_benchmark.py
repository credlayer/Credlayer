from scripts.benchmark import classification_metrics


def test_metrics_on_tiny_synthetic_fixture():
    metrics = classification_metrics({"a", "c"}, {"a": True, "b": True, "c": False, "d": False})
    assert metrics["true_positive"] == 1
    assert metrics["false_positive"] == 1
    assert metrics["false_negative"] == 1
    assert metrics["true_negative"] == 1
    assert metrics["precision"] == 0.5
    assert metrics["recall"] == 0.5
    assert metrics["false_positive_rate"] == 0.5
