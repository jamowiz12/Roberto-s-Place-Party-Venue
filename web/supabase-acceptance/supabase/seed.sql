INSERT INTO public.packages
  (id, name, description, price_per_person, inclusions, active)
VALUES
  (
    1,
    'Standard Catering Package',
    'Our starting catering package for celebrations and special events.',
    300.00,
    '["2 meat/protein dishes", "1 pasta or vegetable dish", "Rice", "Fresh fruit", "Drinks"]'::jsonb,
    true
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price_per_person = EXCLUDED.price_per_person,
  inclusions = EXCLUDED.inclusions,
  active = EXCLUDED.active;
