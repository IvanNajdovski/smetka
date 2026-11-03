"""parsers/vero.py keeps rows Vero marks unavailable ("Не"), with
in_stock false (user decision 2026-11-03: Vero's flag is unreliable;
Gala and Granny Smith were on the shelf at Веро 9 while marked "Не")."""
from parsers import vero

HEADER = ("<tr><th>Назив на стока</th><th>Продажна цена (со ДДВ)</th><th>Единечна цена</th>"
          "<th>Достапност во продажен објект</th><th>Опис на стока</th><th>Редовна цена (со ДДВ)</th>"
          "<th>Попуст (%)</th><th>Времетраење на промоција или попуст</th></tr>")


def row(name, price, available):
    return (f"<tr><td>{name}</td><td>{price}</td><td>{price} ден/кг</td><td>{available}</td>"
            f"<td>ОВОШЈЕ - ОВОШЈЕ СВЕЖО</td><td>{price}</td><td></td><td></td></tr>")


def test_unavailable_rows_are_kept_with_in_stock_false():
    html = f"<html><head><meta charset=\"utf-8\"></head><body><table>{HEADER}{row('ЈАБОЛКА АЈДАРЕТ', 39, 'Да')}{row('ЈАБОЛКА ГАЛА КГ', 69, 'Не')}</table></body></html>".encode()
    rows, unavailable = vero.parse(html)
    assert [(r["raw_string"], r["in_stock"]) for r in rows] == [("ЈАБОЛКА АЈДАРЕТ", True), ("ЈАБОЛКА ГАЛА КГ", False)]
    assert unavailable == 1
