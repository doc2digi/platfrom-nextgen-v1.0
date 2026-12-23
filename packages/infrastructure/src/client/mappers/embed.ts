export function getLearnerUrl(projectId: string) {
  return `${window.location.origin}/app/projects/${projectId}/learn`;
}

export function getEmbedCode(projectId: string) {
  const learnerUrl = getLearnerUrl(projectId);
  return `<iframe src="${learnerUrl}" width="100%" height="720" allow="fullscreen; picture-in-picture" loading="lazy" style="border:0;border-radius:16px;overflow:hidden;"></iframe>`;
}
