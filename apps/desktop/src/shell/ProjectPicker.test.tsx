import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import type { Backend } from '../api/backend';
import { useApp } from '../state/app';
import { ProjectPicker } from './ProjectPicker';

beforeEach(() => {
  const projects = [{ id: 'a', name: 'HookSync' }, { id: 'b', name: 'Funky Friday' }];
  useApp.setState({ projectId: null, backend: { listProjects: () => Promise.resolve(projects) } as unknown as Backend });
});

it('chooses a project with the keyboard and closes', async () => {
  render(<ProjectPicker />);
  const button = screen.getByRole('button', { name: /Proyecto activo/ });
  await expect.poll(() => button.hasAttribute('disabled')).toBe(false);
  fireEvent.keyDown(button, { key: 'ArrowDown' });
  expect(document.activeElement?.textContent).toBe('Todos los proyectos');
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
  fireEvent.click(document.activeElement!);
  expect(useApp.getState().projectId).toBe('a');
  expect(screen.queryByRole('listbox')).toBeNull();
});

it('Escape only closes the menu', async () => {
  render(<ProjectPicker />);
  const button = screen.getByRole('button', { name: /Proyecto activo/ });
  await expect.poll(() => button.hasAttribute('disabled')).toBe(false);
  fireEvent.click(button);
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(screen.queryByRole('listbox')).toBeNull();
  expect(useApp.getState().projectId).toBeNull();
});
