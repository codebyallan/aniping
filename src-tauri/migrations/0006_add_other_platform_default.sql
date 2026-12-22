UPDATE settings
SET value = json_insert(value, '$[#]', 'Other platforms')
WHERE key = 'preferred_platforms'
  AND json_valid(value)
  AND json_type(CASE WHEN json_valid(value) THEN value ELSE 'null' END) = 'array'
  AND json_array_length(CASE WHEN json_valid(value) THEN value ELSE '[]' END) > 0
  AND NOT EXISTS (
    SELECT 1
    FROM json_each(
      CASE
        WHEN json_valid(settings.value) AND json_type(settings.value) = 'array'
          THEN settings.value
        ELSE '[]'
      END
    )
    WHERE value = 'Other platforms'
  );
