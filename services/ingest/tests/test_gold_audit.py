"""gold_audit's offline parts: article codes and brand phrases (2026-11-11)."""
import gold_audit as ga


def test_codes_skip_sizes_and_percent():
    assert ga.raw_codes("НИВЕА ДЕО ФРЕШ ОУШН 150 МЛ. 80052") == {"80052"}
    assert ga.raw_codes("NIVEA 95784 FRESH SENSATION MEN") == {"95784"}
    assert ga.raw_codes("ВОДА 15000 мл") == set()
    assert ga.raw_codes("ИНСТАНТ 1.25 12345.6") == set()


def test_code_conflict_needs_two_known_codes():
    codes = {"80052", "95784"}
    def m(chain, raw):
        return {"id": raw, "chain_id": chain, "raw": raw, "brand_id": None, "size_value": None,
                "size_unit": None, "package_size": 1, "brand_names": ()}
    wrong = [m("a", "НИВЕА ДЕО ФРЕШ ОУШН 150 МЛ. 80052"), m("b", "DEZODORANS NIVEA M 150ML FREШ SENZ 95784")]
    assert any(f["check"] == "code" for f in ga.audit_product(wrong, codes))
    # Spar's own stock number isn't a known code: no conflict
    ok = [m("a", "НИВЕА ДЕО ФРЕШ ОУШН 150 МЛ. 80052"), m("b", "DEZODOR.NIVEA 150ML FREШ OKEAN 550352")]
    assert not any(f["check"] == "code" for f in ga.audit_product(ok, codes))


def test_named_brands_matches_whole_phrases():
    phrases = {"vocna": [(("vocna", "dolina"), "B1")], "zelena": [(("zelena", "dolina"), "B2")]}
    assert ga.named_brands("СОК ВОЧНА ДОЛИНА 1.5л ЈАБОЛКО", phrases) == {"B1"}
    assert ga.named_brands("ВОЧНА СОК 1.5л", phrases) == set()
