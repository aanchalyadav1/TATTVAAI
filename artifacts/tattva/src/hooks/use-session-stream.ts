import { useState, useEffect, useRef } from 'react';
import { AgentStatusStatus, SessionStatus } from '@workspace/api-client-react/src/generated/api.schemas';

type AgentStreamEvent = {
  type: "agent_update";
  agentId: string;
  name: string;
  status: AgentStatusStatus;
  progress: number;
};

type SessionStreamEvent = {
  type: "session_update";
  status: SessionStatus;
  overallProgress: number;
};

type DoneStreamEvent = {
  type: "done";
};

type StreamEvent = AgentStreamEvent | SessionStreamEvent | DoneStreamEvent;

export function useSessionStream(sessionId?: string | null) {
  const [agents, setAgents] = useState<Record<string, AgentStreamEvent>>({});
  const [session, setSession] = useState<{ status: SessionStatus; progress: number } | null>(null);
  const [isDone, setIsDone] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!sessionId) return;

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
                } else if (event.type === 'session_update') {
                  setSession({ status: event.status, progress: event.overallProgress });
                } else if (event.type === 'done') {
                  setIsDone(true);
                }
              } catch (e) {
                // Ignore parse errors for incomplete chunks
              }
            }
          }
        }
      } catch (err: any) {
        if (err.name === 'AbortError') {
          console.log('Stream aborted');
        } else {
          console.error('Stream error:', err);
        }
      }
    };

    connect();

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [sessionId]);

  return { agents, session, isDone };
}
