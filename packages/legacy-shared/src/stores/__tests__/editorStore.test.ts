import { createEditorState, setEditorTab } from '../editorStore';

test('editor tab changes', () => {
  expect(setEditorTab(createEditorState(), 'notes').activeTab).toBe('notes');
});
