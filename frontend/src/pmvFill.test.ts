import { createHash } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";
import { pmvFillSource } from "./pmvFill";

test("the server's security policy allows the practice page script", () => {
  const hash = createHash("sha256").update(`(${pmvFillSource})()`).digest("base64");
  expect(readFileSync(join(__dirname, "../../backend/app.py"), "utf8")).toContain(`"sha256-${hash}"`);
});
