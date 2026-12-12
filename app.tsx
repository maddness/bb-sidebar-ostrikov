// BB Sidebar: a shelved, manually ordered replacement for bb's thread list.
// Manual order stays fixed until the user moves a row. Optional views can sort
// by activity, creation date, or project without changing the saved order.
import { definePluginApp, useBbNavigate, type BbNavigate, type PluginThreadListProps } from "@get-bb/plugin-sdk/app";
import { useLayoutEffect } from "react";
import "./src/theme.css";
import { ThreadInbox } from "./src/ThreadInbox";
import { ParentChip } from "./src/ParentChip";
import { SidebarSettings } from "./src/SidebarSettings";
import { registerThreadHeaderAction } from "./src/bb-sdk";
import { registerSnoozeCommands } from "./src/lib/snooze-commands";

export default definePluginApp((app) => {
  let composeBehindSidebar: BbNavigate["toCompose"] | null = null;

  // App-level navigation keeps the drawer open and leaves focus in the sidebar.
  function SettleNavigation() {
    const navigate = useBbNavigate();
    useLayoutEffect(() => {
      composeBehindSidebar = navigate.toCompose;
      return () => {
        composeBehindSidebar = null;
      };
    }, [navigate]);
    return null;
  }

  const openBackgroundComposer = (projectId: string) => composeBehindSidebar?.({ projectId });
  function Inbox(props: PluginThreadListProps) {
    return <ThreadInbox {...props} openBackgroundComposer={openBackgroundComposer} />;
  }

  app.slots.experimental_appOverlay({ id: "settle-navigation", component: SettleNavigation });

  app.slots.settingsSection({
    id: "sidebar-settings",
    component: SidebarSettings,
  });

  app.slots.experimental_threadList({
    id: "inbox",
    title: "Биби Сайдбар Остриков",
    description: "Shelves, project filtering, manual ordering, and optional sorted views.",
    component: Inbox,
  });

  // An open child thread names its parent here. The list draws a child inside
  // its parent's row, not as a row of its own, so this chip is the way back
  // up from the child's own page.
  registerThreadHeaderAction(app.slots, {
    id: "parent",
    title: "Parent thread",
    component: ParentChip,
  });

  // Palette commands act on the thread in view, so a thread can be snoozed
  // without finding its row.
  registerSnoozeCommands(app.commands);
});
