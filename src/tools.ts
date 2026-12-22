import type { ToolId } from './protocol';

/** The tools Agenteca installs into, in the order they are shown. */
export const TOOLS: ReadonlyArray<{ id: ToolId; label: string }> = [
  { id: 'claude', label: 'Claude Code' },
  { id: 'codex', label: 'Codex' },
  { id: 'copilot', label: 'Copilot' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'opencode', label: 'OpenCode' },
  { id: 'antigravity', label: 'Antigravity' },
  { id: 'codebuddy', label: 'CodeBuddy' },
  { id: 'deepseek', label: 'DeepSeek Harness' },
  { id: 'gemini', label: 'Gemini CLI' },
  { id: 'junie', label: 'Junie (JetBrains)' },
  { id: 'kimi', label: 'Kimi Code' },
  { id: 'mistral', label: 'Mistral Vibe' },
  { id: 'qoder', label: 'Qoder' },
  { id: 'qwen', label: 'Qwen Code' },
  { id: 'trae', label: 'TRAE' },
  { id: 'zcode', label: 'ZCode' },
];

export const toolLabel = (id: string): string => TOOLS.find((x) => x.id === id)?.label ?? id;

/** Keeps the tools the app knows, whatever ahub answers. */
export const asTools = (list: readonly string[] | undefined): ToolId[] =>
  (list ?? []).filter((x): x is ToolId => TOOLS.some((tool) => tool.id === x));
