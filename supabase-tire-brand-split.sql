-- Tires: split the old one-box name ("TOYO OPENCOUNTRY H/T2") into brand (name) + model.
-- Optional: the site already reads old tires correctly, and the admin splits them when you edit one.
-- Safe to run again: only touches tires that still have no model.
update products
set model = substring(trim(name) from position(' ' in trim(name)) + 1),
    name  = split_part(trim(name), ' ', 1)
where category = 'tires'
  and model is null
  and position(' ' in trim(name)) > 0;
