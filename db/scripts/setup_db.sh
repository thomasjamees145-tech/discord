#!/bin/bash
DB_HOST=${DB_HOST:-localhost}
DB_PORT=${DB_PORT:-5432}
DB_NAME=${DB_NAME:-discord_promo}
DB_USER=${DB_USER:-postgres}
DB_PASSWORD=${DB_PASSWORD:-password}
export PGPASSWORD=$DB_PASSWORD

echo "🔄 Setting up database..."
psql -h $DB_HOST -p $DB_PORT -U $DB_USER -tc \
  "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" | grep -q 1 || \
  psql -h $DB_HOST -p $DB_PORT -U $DB_USER \
    -c "CREATE DATABASE $DB_NAME WITH ENCODING='UTF8'"

for file in $(ls "$(dirname $0)/../migrations/"*.sql | sort); do
  echo "→ $(basename $file)"
  psql -h $DB_HOST -p $DB_PORT -U $DB_USER -d $DB_NAME -f "$file"
done

if [ "$SEED" = "true" ]; then
  psql -h $DB_HOST -p $DB_PORT -U $DB_USER -d $DB_NAME \
    -f "$(dirname $0)/../seeds/demo_data.sql"
  echo "✅ Demo data seeded"
fi
echo "✅ Database setup complete!"
