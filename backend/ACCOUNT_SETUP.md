# MECHVO account setup

Run commands from the `backend` directory with the project's virtual
environment active. These setup commands do not reset or delete database data.

1. Create any missing tables with `python -m create_tables`.
2. Create the initial admin interactively with `python create_admin.py`. The
   script prompts for the account details and reads the password without
   displaying it. It refuses to create another admin once one exists.

Public registration creates customer accounts only. Admin accounts must be
created through the interactive setup command; there is no public Admin
registration. The application recognizes only the `customer` and `admin`
account roles.
