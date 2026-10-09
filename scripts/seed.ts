import { db, runMigrations } from "@/server/db";
import { seedDemo } from "@/server/seed/demo";

runMigrations(db);
seedDemo().then(
  () => console.log('Demo ready: use "Open demo" on /login (demo@pulse.test / demo1234).'),
  (e) => {
    console.error("Seeding failed:", e);
    process.exit(1);
  },
);
