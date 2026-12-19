-- Compare current catalogue IDs with the CSV snapshot before entering contents.
-- A recorded item may have a label without a linked catalogue product.
SELECT g.id AS product_id, g.canonical_name, g.status,
       count(i.id) AS content_lines,
       count(i.item_gold_product_id) AS linked_lines,
       string_agg(i.label, ' | ' ORDER BY i.position, i.id) AS labels
FROM gold_products g
JOIN categories c ON c.id = g.category_id
LEFT JOIN gold_pack_items i ON i.pack_gold_product_id = g.id
WHERE c.name_en = 'New Year gift packs'
GROUP BY g.id, g.canonical_name, g.status
ORDER BY g.status, content_lines, g.canonical_name, g.id;
