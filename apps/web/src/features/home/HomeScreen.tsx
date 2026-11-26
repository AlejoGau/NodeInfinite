import type { BusinessProfile, ProcessDraft } from '@nodeinfinite/contracts';
import { ReactFlowProvider } from '@xyflow/react';
import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useToast } from '../../components/ui/toast';
import { industryLabels } from '../../i18n/es';
import { t } from '../../i18n/t';
import { newId } from '../../shared/ids';
import { readString, writeString } from '../../shared/local-storage';
import { usePresence } from '../../shared/use-presence';
import { AssistantPanel } from '../assistant/AssistantPanel';
import { AssistantWithFallback } from '../assistant/assistant-with-fallback';
import { BasicAssistant } from '../assistant/basic/basic-assistant';
import { OllamaAssistant } from '../assistant/local-ai/ollama-assistant';
import { useAssistantConversation } from '../assistant/use-assistant-conversation';
import { LOCAL_AI_BASE_URL, useLocalModel } from '../assistant/use-local-model';
import { BoardCanvas, type FocusRequest } from '../board/canvas/BoardCanvas';
import { findFreeOrigin } from '../board/model/geometry';
import { layoutProcessDraft } from '../board/model/process-layout';
import { useLocalBoardStore } from '../board/use-board';
import { TopBar } from './TopBar';

/** Por ahora hay un solo espacio de trabajo, local. Con cuentas, cada organización tendrá los suyos. */
const LOCAL_WORKSPACE_ID = 'local';
const ASSISTANT_OPEN_KEY = 'nodeinfinite.assistant.open';
const PANEL_EXIT_MS = 200;

function industryOf(profile: BusinessProfile): string | undefined {
  if (profile.industry === 'other') return profile.industryOther;
  return profile.industry ? industryLabels[profile.industry] : undefined;
}

/** Inicio: el tablero libre del negocio y, al costado, el asistente. */
export function HomeScreen({ profile }: { profile: BusinessProfile }) {
  const { store, status } = useLocalBoardStore(LOCAL_WORKSPACE_ID);
  const showToast = useToast();
  const [assistantOpen, setAssistantOpen] = useState(() => readString(ASSISTANT_OPEN_KEY) !== 'false');
  const assistantPresence = usePresence(assistantOpen, PANEL_EXIT_MS);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);

  const localModel = useLocalModel();
  const selectedModel = localModel.status.state === 'available' ? localModel.status.selected : null;
  const assistant = useMemo(
    () =>
      new AssistantWithFallback(
        selectedModel ? new OllamaAssistant({ baseUrl: LOCAL_AI_BASE_URL, model: selectedModel }) : null,
        new BasicAssistant(),
      ),
    [selectedModel],
  );
  const conversation = useAssistantConversation(profile, assistant);

  useEffect(() => {
    writeString(ASSISTANT_OPEN_KEY, String(assistantOpen));
  }, [assistantOpen]);

  useEffect(() => {
    if (status === 'unavailable') showToast(t('board.storageUnavailable'), { tone: 'warning' });
  }, [status, showToast]);

  const showElement = useCallback((elementId: string) => setFocusRequest({ elementId, nonce: Date.now() }), []);

  const acceptDraft = useCallback(
    (draft: ProcessDraft): string => {
      const layout = layoutProcessDraft(draft, findFreeOrigin(store.getSnapshot().elements), newId);
      store.addElements([layout.frame, ...layout.steps], layout.connectors);
      showElement(layout.frame.id);
      showToast(t('board.toast.processAdded', { name: draft.name }), {
        tone: 'success',
        action: { label: t('board.toast.undo'), onAction: () => store.undo() },
      });
      return layout.frame.id;
    },
    [store, showElement, showToast],
  );

  return (
    <ReactFlowProvider>
      <div className="flex h-dvh flex-col bg-background">
        <TopBar
          businessName={profile.businessName}
          subtitle={industryOf(profile)}
          assistantOpen={assistantOpen}
          onToggleAssistant={() => setAssistantOpen((open) => !open)}
        />
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <main className="relative min-w-0 flex-1">
            {status === 'loading' ? (
              <div role="status" className="grid h-full place-items-center text-muted-foreground">
                <span className="flex items-center gap-2">
                  <Loader2 aria-hidden="true" size={18} className="animate-spin" />
                  {t('board.loading')}
                </span>
              </div>
            ) : (
              <BoardCanvas store={store} focusRequest={focusRequest} onOpenAssistant={() => setAssistantOpen(true)} />
            )}
          </main>
          {assistantPresence.mounted && (
            <AssistantPanel
              presence={assistantPresence.state}
              conversation={conversation}
              modelStatus={localModel.status}
              onSelectModel={localModel.selectModel}
              onRecheckModel={localModel.recheck}
              onClose={() => setAssistantOpen(false)}
              onAcceptDraft={acceptDraft}
              onShowElement={showElement}
            />
          )}
        </div>
      </div>
    </ReactFlowProvider>
  );
}
