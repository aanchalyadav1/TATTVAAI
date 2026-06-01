import { useState, useEffect, useRef } from 'react';
import { AgentStatusStatus, SessionStatus } from '@workspace/api-client-react/src/generated/api.schemas';

type AgentStreamEvent = {
  type: "agent_update";
  agentId: string;
  name: string;
  status: AgentStatusStatus;
  progress: number;
  errorMessage?: string | null;
  output?: string | null;
};

type SessionStreamEvent = {
  type: "session_update";
  status: SessionStatus;
  overallProgress: number;
};

type RetryAttemptEvent = {
  type: "retry_attempt";
  agentId: string;
  agentName: string;
  attempt: number;
  maxRetries: number;
  error: string;
};

type ErrorEvent = {
  type: "error";
  message: string;
};

type DoneStreamEvent = {
  type: "done";
};

type SessionResumedEvent = {
  type: "session_resumed";
  resumeCount: number;
  startFrom: string;
};

type StreamEvent =
  | AgentStreamEvent
  | SessionStreamEvent
  | RetryAttemptEvent
  | ErrorEvent
  | DoneStreamEvent
  | SessionResumedEvent;

export interface RetryInfo {
  agentId: string;
  agentName: string;
  attempt: number;
  maxRetries: number;
  error: string;
}

export function useSessionStream(sessionId?: string | null) {
  const [agents, setAgents] = useState<Record<string, AgentStreamEvent>>({});
  const [session, setSession] = useState<{ status: SessionStatus; progress: number } | null>(null);
  const [isDone, setIsDone] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [retryInfo, setRetryInfo] = useState<RetryInfo | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!sessionId) return;

    setAgents({});
    setSession(null);
    setIsDone(false);
    setSessionError(null);
    setRetryInfo(null);

    abortControllerRef.current = new AbortController();
    const { signal } = abortControllerRef.current;

    const connect = async () => {
      try {
        const response = await fetch(`/api/research/sessions/${sessionId}/stream`, { signal });
        if (!response.body) return;

        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const text = decoder.decode(value, { stream: true });
          const lines = text.split('\n');

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const event = JSON.parse(line.slice(6)) as StreamEvent;

                if (event.type === 'agent_update') {
                  setAgents(prev => ({ ...prev, [event.agentId]: event }));
                  setRetryInfo(prev => prev?.agentId === event.agentId ? null : prev);
                } else if (event.type === 'session_update') {
                  setSession({ status: event.status, progress: event.overallProgress });
                } else if (event.type === 'retry_attempt') {
                  setRetryInfo({
                    agentId: event.agentId,
                    agentName: event.agentName,
                    attempt: event.attempt,
                    maxRetries: event.maxRetries,
                    error: event.error,
                  });
                } else if (event.type === 'error') {
                  setSessionError(event.message);
                } else if (event.type === 'done') {
                  setIsDone(true);
                  setSessionError(null);
                  setRetryInfo(null);
                } else if (event.type === 'session_resumed') {
                  setSessionError(null);
                  setRetryInfo(null);
                }
              } catch {
                // Ignore parse errors for incomplete chunks
              }
            }
          }
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
          // intentional
        } else {
          console.error('Stream error:', err);
        }
      }
    };

    connect();

    return () => {
      abortControllerRef.current?.abort();
    };
  }, [sessionId]);

  return { agents, session, isDone, sessionError, retryInfo };
}
