// Cloud Shell 専用。受信関数には同梱しない。
import { openSync, closeSync, writeFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { connect, nowSeconds } from "./session.js";
import { issue, inspect } from "./admin.js";

const project = "yamanote-escape";
function cloud(...args) {
  return execFileSync("gcloud", [...args, "--project=" + project], {
    encoding: "utf8", stdio: ["inherit", "pipe", "inherit"],
  }).trim();
}
function run(command, ...args) {
  return cloud("run", "services", command, "owntracks", "--region=asia-northeast1", ...args);
}
function isPublic() {
  const policy = JSON.parse(run("get-iam-policy", "--format=json"));
  return (policy.bindings ?? []).some(b =>
    b.role === "roles/run.invoker" && b.members.includes("allUsers"));
}
function access(open) {
  run(open ? "add-iam-policy-binding" : "remove-iam-policy-binding",
    "--member=allUsers", "--role=roles/run.invoker", "--quiet");
  if (isPublic() !== open) throw new Error("IAM");
}

async function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.env.CI ||
      process.env.FIRESTORE_EMULATOR_HOST) throw new Error("TTY");
  const ios = process.argv[3] === "--ios";
  if (process.argv.length !== (ios ? 4 : 3)) throw new Error("usage");
  const minutes = Number(process.argv[2]);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 120) throw new Error("minutes");
  const url = run("describe", "--format=value(status.url)");
  if (!/^https:\/\/[a-z0-9.-]+\.run\.app$/.test(url) || isPublic()) {
    console.error("URL または既存の公開設定を確認してください。");
    return;
  }
  const ttl = JSON.parse(cloud("firestore", "fields", "ttls", "list",
    "--database=(default)", "--format=json"));
  if (!ttl.some(f => f.name?.endsWith("/collectionGroups/owntracksTrials/fields/expiresAt") &&
      f.ttlConfig?.state === "ACTIVE")) {
    console.error("TTL が ACTIVE になるまで検証を開始できません。");
    return;
  }
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  await windowSession({ terminal, minutes, url, db: connect(), isPublic, access, ios });
}

export async function windowSession({ terminal, minutes, url, db, isPublic, access, ios = false, directory = homedir(), write = console.log }) {
  let device;
  let file;
  let timer;
  let interrupted = false;
  const stop = () => { interrupted = true; terminal.close(); };
  const signals = ["SIGTERM", "SIGHUP", "SIGINT"];
  for (const signal of signals) process.on(signal, stop);
  terminal.on("SIGINT", stop);
  terminal.on("close", () => { interrupted = true; });
  try {
    write(project, url);
    write(`${minutes} 分間、HTTP を一般公開します。本人の同意を確認し、端末1台のみで検証します。`);
    write("最新位置、時刻、精度、電池残量を保存し、終了・撤回時に削除します。");
    if (ios) write("本人専用の .otrc に一時パスワードを保存します。取り込み後にダウンロードしたコピーを削除してください。");
    if (await terminal.question("承認する場合は open-trial > ") !== "open-trial" || interrupted) return;
    device = await issue(db, minutes, true);
    if (interrupted) return;
    write("端末ID（緊急削除用）", device.id);
    if (ios) {
      const path = join(directory, `yamanote-${device.id.slice(0, 12)}.otrc`);
      const settings = {
        _type: "configuration", mode: 3, monitoring: 0, url: url + "/",
        auth: true, usePassword: true, username: device.id, password: device.password,
        deviceId: device.id, tid: device.id.slice(0, 2).toUpperCase(),
        extendedData: false, cmd: false, allowRemoteLocation: false, remoteConfiguration: false,
      };
      // 既存ファイルには触れず、書き込み途中の失敗でも削除できるようにする。
      const fd = openSync(path, "wx", 0o600);
      file = path;
      try {
        writeFileSync(fd, JSON.stringify(settings));
      } finally {
        closeSync(fd);
      }
    }
    access(true);
    if (file) {
      write("iPhone 用ファイル（転送・画面共有禁止）", file);
    } else {
      write("OwnTracks HTTP / Basic 認証。転送・画面共有禁止");
      write("URL", url + "/", "\nUsername", device.id, "\nPassword", device.password);
    }
    write("終了", new Date(device.end * 1000).toISOString(), " / Enter で状況表示、stop で終了");
    timer = setTimeout(stop, Math.max(0, device.end - nowSeconds()) * 1000);
    for await (const line of terminal) {
      if (line.trim() === "stop" || interrupted) break;
      write(await inspect(db, device.id));
    }
  } finally {
    clearTimeout(timer);
    terminal.close();
    if (file) {
      try {
        rmSync(file, { force: true });
      } catch {
        console.error("Cloud Shell の .otrc を手動で削除してください。");
        process.exitCode = 1;
      }
    }
    if (device) {
      try {
        const result = await inspect(db, device.id, true);
        if (!result.deleted) throw new Error();
        write("資格・位置の削除を確認しました。");
      } catch {
        console.error("削除を確認できません。admin.js revoke で再確認してください。");
        process.exitCode = 1;
      }
      try {
        if (isPublic()) access(false);
        write("allUsers の起動権限がないことを確認しました。");
      } catch {
        console.error("公開停止を確認できません。緊急停止手順を実行してください。");
        process.exitCode = 1;
      }
    }
    for (const signal of signals) process.off(signal, stop);
    await db.terminate();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(() => {
  console.error("検証を中断しました。公開範囲、端末の送信停止、削除を確認してください。");
  process.exitCode = 1;
});
