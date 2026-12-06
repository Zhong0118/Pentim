import { readFile } from "node:fs/promises";
import { join } from "node:path";

const releases = "https://github.com/Zhong0118/Pentim/releases";
const number = "(?:0|[1-9][0-9]*)";
const versionPattern = [number, number, number].join("\\.");
const stable = new RegExp(`^${versionPattern}$`);
const installer = new RegExp(`^Pentim-(${versionPattern})-arm64\\.dmg(?:\\.sha256)?$`);
const cache = "public, max-age=0, s-maxage=60, stale-while-revalidate=60";
const template = () => readFile(join(process.cwd(), "site/dist/release-template.html"), "utf8");

export function createPentimHandler(fetchRelease = fetch, loadTemplate = template) {
	return async (req, res) => {
		res.setHeader("Cache-Control", "no-store");
		if (req.method !== "GET" && req.method !== "HEAD") {
			res.setHeader("Allow", "GET, HEAD");
			return res.status(405).end();
		}
		const file = req.query?.file;
		if (file !== undefined && file !== "latest.dmg" && file !== "latest.dmg.sha256") {
			const match = typeof file === "string" && installer.exec(file);
			if (!match) return res.status(404).end();
			res.setHeader("Location", `${releases}/download/v${match[1]}/${file}`);
			return res.status(307).end();
		}

		res.setHeader("Access-Control-Allow-Origin", "*");
		try {
			const response = await fetchRelease(`${releases}/latest/download/pentim-release.json`, {
				signal: AbortSignal.timeout(6000),
			});
			if (!response.ok) throw new Error("Release manifest unavailable");
			const { version, sha256, bytes } = await response.json();
			if (typeof version !== "string" || !stable.test(version) ||
				typeof sha256 !== "string" || !/^[0-9a-f]{64}$/.test(sha256) ||
				!Number.isSafeInteger(bytes) || bytes <= 0) throw new Error("Incomplete release manifest");

			if (file) {
				const suffix = file === "latest.dmg" ? "" : ".sha256";
				res.setHeader("Location", `/downloads/Pentim-${version}-arm64.dmg${suffix}`);
				res.setHeader("Cache-Control", cache);
				return res.status(307).end();
			}
			res.setHeader("Content-Type", "text/html; charset=utf-8");
			const body = Buffer.from((await loadTemplate()).replaceAll("{{publishedVersion}}", version));
			// Installed clients request just the HTML prefix for the version meta tag.
			const prefix = /^bytes=0-(\d+)$/.exec(req.headers?.range ?? "");
			if (prefix && req.method === "GET") {
				const end = Math.min(Number(prefix[1]), body.length - 1);
				res.setHeader("Content-Range", `bytes 0-${end}/${body.length}`);
				return res.status(206).end(body.subarray(0, end + 1));
			}
			res.setHeader("Cache-Control", cache);
			return res.status(200).end(req.method === "HEAD" ? undefined : body);
		} catch {
			res.setHeader("Retry-After", "60");
			res.setHeader("Content-Type", "text/html; charset=utf-8");
			return res.status(503).end(req.method === "HEAD" ? undefined :
				`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>Pentim 下载</title><p>暂时无法读取最新版本。<a href="${releases}">在 GitHub 查看正式版与校验文件</a></p></html>`);
		}
	};
}

export default createPentimHandler();
