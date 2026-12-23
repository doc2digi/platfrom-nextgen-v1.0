export type EditorState = {
  activeTab: 'timeline' | 'questions' | 'chapters' | 'notes';
  selectedQuestionId: string | null;
};

export function createEditorState(overrides?: Partial<EditorState>): EditorState {
  return {
    activeTab: 'timeline',
    selectedQuestionId: null,
    ...overrides,
  };
}

export function setEditorTab(state: EditorState, activeTab: EditorState['activeTab']): EditorState {
  return { ...state, activeTab };
}
