export interface RedactedData {
  hook_event_name?: string;
  session_id?: string;
  tool_name?: string;
  notification_type?: string;
  error?: string;
  agent_type?: string;
  cwd?: string;
  model?: string;
  reason?: string;
  source?: string;
}
export interface RedactedRecord {
  v: 1;
  id: string;
  ts: string;
  type: string;
  source?: string;
  data: RedactedData;
}
export function redactRecords(records: unknown[]): RedactedRecord[];
