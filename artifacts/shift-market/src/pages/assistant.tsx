import { useEffect, useRef, useState } from 'react';
import { BrainCircuit, SendHorizontal } from 'lucide-react';
import { ApiError, useAskAssistant, type AskAnswer } from '@workspace/api-client-react';
import { useI18n } from '@/lib/i18n';
import { PageFrame, PageHead, demoSource } from '@/components/common';
import { DataSourceBadge } from '@/components/data-trust';
import { useSession } from '@/lib/session';
import { Button, Card, CardHeader } from '@/components/ui';

const suggestions = [
  'Почему продажи упали?',
  'Какие SKU стоит масштабировать?',
  'Почему ROAS снизился?',
  'Какой конкурент сейчас представляет наибольшую угрозу?',
  'Что произойдёт, если увеличить рекламный бюджет на 20%?',
];

type Turn = { id: number; question: string; answer?: AskAnswer; error?: string };

export default function AssistantPage() {
  const { locale, t } = useI18n();
  const { signedIn } = useSession();
  const ask = useAskAssistant();
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns]);

  const submit = (text: string) => {
    const trimmed = text.trim();
    if (trimmed.length < 2 || ask.isPending) return;
    const id = nextId.current++;
    setTurns((current) => [...current, { id, question: trimmed }]);
    setQuestion('');
    ask.mutate({ data: { question: trimmed.slice(0, 500), locale } }, {
      onSuccess: (answer) => setTurns((current) => current.map((turn) => (turn.id === id ? { ...turn, answer } : turn))),
      onError: (error) => {
        const message = error instanceof ApiError && error.status === 429
          ? t('Слишком много вопросов подряд. Подождите минуту.')
          : t('Не удалось получить ответ. Повторите попытку.');
        setTurns((current) => current.map((turn) => (turn.id === id ? { ...turn, error: message } : turn)));
      },
    });
  };

  return (
    <PageFrame className="assistant-page">
      <PageHead title="Спросить Reflect" lead="Спросите о своих данных." subtitle="Ответы строятся только на данных Reflect. Если данных не хватает, ассистент так и скажет." />
      <div className="assistant-layout">
        <Card padding="none" className="assistant-thread" aria-live="polite" data-testid="assistant-thread">
          {turns.length === 0 && <p className="assistant-empty">{t('Выберите вопрос или задайте свой.')}</p>}
          {turns.map((turn) => (
            <div className="assistant-turn" key={turn.id}>
              <div className="bubble user"><span className="bubble-author">{t('Вы')}</span>{turn.question}</div>
              {turn.answer ? (
                <div className="bubble assistant" data-testid="assistant-answer">
                  <span className="bubble-author"><BrainCircuit size={12} aria-hidden /> Reflect</span>
                  <div className="bubble-body">{turn.answer.answer}</div>
                  <div className="bubble-meta">
                    <span>{t(turn.answer.mode === 'AI' ? 'Ответ ИИ по данным' : 'Ответ по правилам (ИИ не подключён)')}</span>
                    {turn.answer.insufficientData && <span className="status-tag tag-optimize">{t('Мало данных')}</span>}
                    {turn.answer.references.length > 0 && <span>{t('Связанные товары:')} {turn.answer.references.join(', ')}</span>}
                    {/* Signed in, the assistant answers from the workspace's data; a guest gets the demo shop. */}
                    <DataSourceBadge source={signedIn ? 'USER DATA' : demoSource} />
                  </div>
                </div>
              ) : turn.error ? (
                <div className="bubble assistant error" role="alert">{turn.error}</div>
              ) : (
                <div className="bubble assistant pending"><span className="typing" aria-label={t('Думаю…')}><i /><i /><i /></span></div>
              )}
            </div>
          ))}
          <div ref={endRef} />
        </Card>
        <Card as="aside" padding="none" className="assistant-aside" aria-label={t('Частые вопросы')}>
          <CardHeader title={t('Частые вопросы')} />
          <div className="rf-card__body assistant-suggestions">
          {suggestions.map((suggestion) => (
            <button type="button" className="suggestion" key={suggestion} onClick={() => submit(t(suggestion))} disabled={ask.isPending} data-testid="assistant-suggestion">{t(suggestion)}</button>
          ))}
          </div>
        </Card>
      </div>
      <form className="assistant-form" onSubmit={(event) => { event.preventDefault(); submit(question); }}>
        <label htmlFor="assistant-question" className="sr-only">{t('Ваш вопрос')}</label>
        <input id="assistant-question" value={question} maxLength={500} onChange={(event) => setQuestion(event.target.value)} placeholder={t('Например: какие товары скоро закончатся?')} autoComplete="off" data-testid="input-assistant-question" />
        <Button type="submit" pending={ask.isPending} disabled={question.trim().length < 2} icon={<SendHorizontal />} data-testid="button-assistant-ask">{ask.isPending ? t('Думаю…') : t('Спросить')}</Button>
      </form>
    </PageFrame>
  );
}
