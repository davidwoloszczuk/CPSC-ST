import { spawnSync } from "node:child_process";

const [name, ...commands] = process.argv.slice(2);
if (!name || commands.length === 0) {
  console.error("Usage: node scripts/run-gate.mjs <gate name> <command> [<command> ...]");
  process.exit(2);
}

for (const command of commands) {
  console.info(`\n[${name}] $ ${command}`);
  const result = spawnSync(command, { stdio: "inherit", shell: true });
  if (result.status !== 0) {
    console.error(`\n${name}: FAIL (${command} exited ${result.status ?? "with a signal"})`);
    process.exit(1);
  }
}
console.info(`\n${name}: PASS`);
