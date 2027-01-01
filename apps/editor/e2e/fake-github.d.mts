export interface FakePull {
  state: string;
  html_url: string;
  title: string;
  body: string;
  base: { ref: string };
  head: { ref: string };
}
export class FakeGitHub {
  constructor(files?: Record<string, string> | null, options?: { repo?: string; token?: string });
  token: string;
  refs: Map<string, string>;
  pulls: FakePull[];
  calls: string[];
  chosen: boolean;
  files(branch: string): Record<string, string>;
  edit(branch: string, files: Record<string, string>): void;
  merge(pull: FakePull): void;
  handle(method: string, url: string, auth: string | null, body: unknown): { status: number; body: unknown };
}
