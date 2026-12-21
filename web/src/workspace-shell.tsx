import { useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { sectionOfKind } from './context-model';
import { ArrowRight, ArrowUpRight, BookOpen, ChevronDown, FolderOpen, Layers3, Menu, PanelLeft, RefreshCw, X } from 'lucide-react';
import { version } from '../package.json';
import { workspacePath, type Inventory } from './api';
import { checkoutShown, productName } from './guide-model';
import { Brand, Failure, StatePill } from './components';
import { clearedSelection, type Navigate, type Route } from './routes';

// The docs site groups all patch builds of a release under its major.minor.
const docsVersion = version.split('.').slice(0,2).join('.');

export interface WorkspaceControls {
  current?: Inventory;
  workspaces: Inventory[];
  choose: (value: string) => void;
  reload: () => void;
  reloading: boolean;
  error: string;
}

function WorkspacePicker({ current, workspaces, choose, reload, reloading }: WorkspaceControls) {
  return (
    <div className="workspace-control">
      <FolderOpen size={19} aria-hidden="true" />
      <div className="workspace-select">
        <select aria-label="Workspace" value={current ? workspacePath(current.scope) : ''}
          title={current ? [current.scope.repo, current.scope.worktree].join(' · ') : undefined}
          onChange={event => choose(event.target.value)} disabled={workspaces.length === 0}>
          {!current && <option value="">{workspaces.length ? 'Choose workspace' : 'No attached workspaces'}</option>}
          {workspaces.map(({ scope }) => {
            const showWorktree = checkoutShown(scope, workspaces.map(item => item.scope));
            return <option key={workspacePath(scope)} value={workspacePath(scope)}>
              {productName(scope.product)}{scope.product !== scope.repo ? ' · ' + scope.repo : ''}{showWorktree ? ' · ' + scope.worktree : ''}
            </option>;
          })}
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </div>
      <button className="icon-button workspace-reload" type="button" title="Reload workspace list"
        aria-label="Reload workspace list" disabled={reloading} onClick={reload}><RefreshCw size={16} /></button>
    </div>
  );
}

const compactLayout = window.matchMedia('(max-width: 900px)');
function subscribeLayout(update: () => void) {
  compactLayout.addEventListener('change', update);
  return () => compactLayout.removeEventListener('change', update);
}

function Sidebar({ children }: { children: ReactNode }) {
  const drawer = useRef<HTMLDialogElement>(null);
  const compact = useSyncExternalStore(subscribeLayout, () => compactLayout.matches);
  const [collapsed, setCollapsed] = useState(false);

  if (compact) return (
    <aside className="sidebar compact" aria-label="Application">
      <div className="sidebar-heading">
        <Brand />
        <button type="button" className="menu-toggle" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}>
          <Menu size={19} aria-hidden="true" /> Menu
        </button>
      </div>
      <dialog className="navigation-drawer" ref={drawer} aria-label="Product navigation"
        onClickCapture={event => {
          // Release modal focus before a section handler focuses the main content.
          if (event.target === event.currentTarget || (event.target instanceof Element && event.target.closest('button, a'))) {
            event.currentTarget.close();
          }
        }}>
        <div className="drawer-body">
          <div className="sidebar-heading">
            <Brand />
            <button type="button" className="menu-toggle" aria-label="Close navigation"><X size={20} /></button>
          </div>
          {children}
        </div>
      </dialog>
    </aside>
  );

  return (
    <aside className={'sidebar' + (collapsed ? ' collapsed' : '')} aria-label="Application">
      <div className="sidebar-heading">
        {!collapsed && <Brand />}
        <button type="button" className="menu-toggle" aria-label="Toggle navigation" aria-expanded={!collapsed}
          title={collapsed ? 'Show navigation' : 'Hide navigation'} onClick={() => setCollapsed(!collapsed)}>
          <PanelLeft size={17} />
        </button>
      </div>
      {!collapsed && children}
    </aside>
  );
}

export function WorkspaceShell({ workspace, route, navigate, main, navigation, search, action, contextLoaded, children }: {
  workspace: WorkspaceControls;
  route: Route;
  navigate: Navigate;
  main: RefObject<HTMLElement | null>;
  navigation: ReactNode;
  search: ReactNode;
  action?: ReactNode;
  contextLoaded?: boolean;
  children: ReactNode;
}) {
  const { current, error } = workspace;
  const explorer = route.view === 'atlas';
  const section = explorer || route.section === 'operations' ? 'operations' : 'features';
  const SwitchIcon = explorer ? BookOpen : Layers3;
  const status = explorer ? 'Local product explorer' : current?.has_context ? 'Local product guide' : 'Local workspace';
  const checkout = current && checkoutShown(current.scope, workspace.workspaces.map(item => item.scope)) ? current.scope.worktree : '';
  const detail = explorer || contextLoaded ? checkout
    : current?.has_context ? 'context not loaded' : 'inventory #' + current?.inventory_id;
  function switchView() {
    window.scrollTo(0, 0);
    // The selected record goes with the reader in both directions.
    const id = route.id && route.id.includes(':') ? route.id : undefined;
    navigate({ ...clearedSelection, view: explorer ? 'guide' : 'atlas', id,
      section: explorer && id ? sectionOfKind(id.split(':')[0])?.id ?? section : section });
  }
  return (
    <div className="portal">
      <a className="skip-link" href="#main" onClick={event => {
        event.preventDefault();
        main.current?.focus();
        main.current?.scrollIntoView();
      }}>Skip to content</a>
      <Sidebar>
        {current && !route.capture && (
          <button type="button" className="workspace-switch" onClick={switchView}>
            <SwitchIcon size={17} aria-hidden="true" />
            {explorer ? 'Product guide' : 'Product explorer'}
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        )}
        {navigation}
        <nav className="navigation portal-resources" aria-label="Resources">
          <a href={`https://contexture.tools/v/${docsVersion}/guides/`} target="_blank" rel="noopener noreferrer"
            title={`Open Contexture ${docsVersion} documentation in a new tab`}>
            <BookOpen size={18} aria-hidden="true"/>Documentation
            <span className="nav-count">{docsVersion}</span><ArrowUpRight size={15} aria-hidden="true"/>
          </a>
        </nav>
        <div className="sidebar-status">
          <span><i />{status}</span>
          {current && <small title={current.scope.repo + ' · ' + current.scope.worktree}>{[current.scope.repo, detail].filter(Boolean).join(' · ')}</small>}
        </div>
      </Sidebar>
      <div className="workspace-main">
        <header className="workspace-bar">
          {search}
          <div className="workspace-actions">
            <WorkspacePicker {...workspace} />
            {action}
            <StatePill tone="neutral">Local</StatePill>
          </div>
        </header>
        <main id="main" ref={main} tabIndex={-1}>
          {error && <div className="content inline-error"><Failure message={error} /></div>}
          {children}
        </main>
      </div>
    </div>
  );
}
