import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { StudioMarkdown } from './StudioMarkdown';
import { TiptapParagraph } from './TiptapParagraph';
import './flashcardBlock.css';

type Card = { prompt: string; answer: string };
const emptyCard: Card = { prompt: '', answer: '' };
const maxCards = 30;
export const flashcardTitle = 'Quick revision — Flashcards';
export const starterFlashcards = JSON.stringify([emptyCard]);

export function readFlashcards(fields: Record<string, string>): Card[] | null {
  if (!fields.cards) return [{ prompt: fields.title ?? '', answer: fields.body ?? '' }];
  try {
    const cards: unknown = JSON.parse(fields.cards);
    if (!Array.isArray(cards) || !cards.length || cards.length > maxCards || cards.some(card =>
      !card || typeof card.prompt !== 'string' || typeof card.answer !== 'string')) return null;
    return cards.map(({ prompt, answer }) => ({ prompt, answer }));
  } catch { return null; }
}

export function FlashcardBlock({ fields }: { fields: Record<string, string> }) {
  const cards = readFlashcards(fields) ?? [];
  const [position, setPosition] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const restoreFaceFocus = useRef(false);
  const index = Math.min(position, cards.length - 1);
  const card = cards[index];
  if (!card) return null;
  function move(next: number) {
    setPosition(next);
    setRevealed(false);
  }
  function toggleFace() {
    restoreFaceFocus.current = true;
    setRevealed(current => !current);
  }
  function focusFace(element: HTMLButtonElement | null) {
    if (!element || !restoreFaceFocus.current) return;
    restoreFaceFocus.current = false;
    element.focus();
  }
  return <section className="cv-flashcards" aria-label="Revision flashcards">
    {(fields.cards ? fields.title : flashcardTitle) && <h3>{fields.cards ? fields.title : flashcardTitle}</h3>}
    <div className="cv-flashcard">
      <div className="cv-flashcard-status">
        <span aria-live="polite">Revision card {index + 1} / {cards.length}</span>
        <span>{revealed ? 'Answer' : 'Question'}</span>
      </div>
      <div className="cv-flashcard-face">
        {revealed ? <div className="cv-flashcard-answer">
          <StudioMarkdown>{card.answer}</StudioMarkdown>
          <button type="button" ref={focusFace} onClick={toggleFace}>Show question</button>
        </div> : <button type="button" ref={focusFace} className="cv-flashcard-question" onClick={toggleFace}>
          <strong>{card.prompt}</strong>
          <span>Click to reveal answer</span>
        </button>}
      </div>
      <div className="cv-flashcard-navigation">
        <button type="button" disabled={index === 0} onClick={() => move(index - 1)}><ChevronLeft size={16}/> Previous</button>
        <button type="button" disabled={index === cards.length - 1} onClick={() => move(index + 1)}>Next <ChevronRight size={16}/></button>
      </div>
    </div>
  </section>;
}

export function FlashcardEditor({ fields, change, select, promptRef }: {
  fields: Record<string, string>; change: (fields: Record<string, string>) => void;
  select: () => void; promptRef: (element: HTMLTextAreaElement | null) => void;
}) {
  const cards = readFlashcards(fields) ?? [emptyCard];
  const title = fields.cards ? fields.title : flashcardTitle;
  const [position, setPosition] = useState(0);
  const index = Math.min(position, cards.length - 1);
  const card = cards[index];
  function save(next: Card[], heading = title) {
    const { body: _oldAnswer, ...rest } = fields;
    change({ ...rest, title: heading, cards: JSON.stringify(next) });
  }
  function updateCard(key: keyof Card, value: string) {
    save(cards.map((item, number) => number === index ? { ...item, [key]: value } : item));
  }
  return <div className="cv-flashcard cv-flashcard-editor">
    <label>Deck title<input value={title ?? ''} onFocus={select} onChange={event => save(cards, event.target.value)}/></label>
    <div className="cv-flashcard-edit-controls" role="group" aria-label="Manage flashcards">
      <button type="button" aria-label="Previous card" disabled={index === 0} onClick={() => setPosition(index - 1)}><ChevronLeft size={16}/></button>
      <span>Card {index + 1} of {cards.length}</span>
      <button type="button" aria-label="Next card" disabled={index === cards.length - 1} onClick={() => setPosition(index + 1)}><ChevronRight size={16}/></button>
      <button type="button" disabled={cards.length >= maxCards} onClick={() => { save([...cards, emptyCard]); setPosition(cards.length); }}><Plus size={16}/> Add card</button>
      <button type="button" disabled={cards.length === 1} onClick={() => {
        save(cards.filter((_, number) => number !== index));
        setPosition(Math.min(index, cards.length - 2));
      }}><Trash2 size={16}/> Remove card</button>
    </div>
    <label>Prompt<textarea rows={1} ref={promptRef} placeholder="Write a question or term" value={card.prompt}
      onFocus={select} onChange={event => updateCard('prompt', event.target.value)}/></label>
    <div className="cv-flashcard-answer">
      <span className="cv-flashcard-label" aria-hidden="true">Answer</span>
      <TiptapParagraph key={index} value={card.answer} change={value => updateCard('answer', value)}
        select={select} ariaLabel="Flashcard answer" slashCommands={false}/>
    </div>
  </div>;
}
