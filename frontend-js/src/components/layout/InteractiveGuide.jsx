"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleHelp, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useSidebar } from "@/hooks/use-sidebar";

const guides = [
  {
    path: "/dashboard",
    name: "Dashboard",
    steps: [
      ["Welcome to your dashboard", "See a quick overview of your work from home activity.", "h1"],
      [
        "View the schedule",
        "Browse work from home schedules on the calendar. Select a date to see its details.",
        "main section",
      ],
    ],
  },
  {
    path: "/attendance/logs",
    name: "Attendance Logs",
    steps: [
      ["Review punch history", "Review recorded work-from-home punches.", "[data-guide-target='attendance-logs-table']"],
      ["Search attendance logs", "Search the log by employee or record details, then press Enter.", "[placeholder='Search attendance logs...']"],
      ["Filter by date", "Choose a date range or preset to narrow the log.", "[data-guide-target='attendance-logs-date-filter']"],
    ],
  },
  {
    path: "/attendance",
    name: "Attendance",
    steps: [
      ["Today's status", "Your current attendance status appears here.", "[data-guide-target='attendance-status']"],
      ["Recorded times", "Review your time-in and time-out records for today.", "[data-guide-target='attendance-recorded-times']"],
      ["Planned hours", "Check the hours listed for today's approved schedule.", "[data-guide-target='attendance-planned-hours']"],
      ["View attendance logs", "Open your attendance history for earlier days.", "[data-guide-target='attendance-logs-link']"],
    ],
  },
  {
    path: "/request/approvals",
    name: "Request Approvals",
    steps: [
      ["Review requests", "See the work from home requests assigned to you.", "h1"],
      [
        "Search and filter",
        "Find a request by employee or purpose, then narrow by date or status.",
        "[placeholder='Search transaction, employee, or purpose']",
      ],
      [
        "Take action",
        "Open or approve a request from its row after reviewing the details.",
        "main table",
      ],
    ],
  },
  {
    path: "/request/create",
    name: "Create Request",
    steps: [
      ["Start a request", "Enter the dates and details for your work from home request.", "h1"],
      [
        "Add request details",
        "Complete the required fields and briefly explain your request.",
        "main form",
      ],
      [
        "Review before sending",
        "Check the summary, then choose Submit Request when everything looks right.",
        { selector: "main button", text: "Submit Request" },
      ],
    ],
  },
  {
    path: "/request/gatepass",
    name: "Gatepass",
    steps: [
      [
        "Your gatepass",
        "Review your weekly gatepass and its approved WFH schedule.",
        "[data-guide-target='gatepass-document']",
      ],
      [
        "Download your pass",
        "Choose Download PDF or Download image to save a copy.",
        "[data-guide-target='gatepass-exports']",
      ],
    ],
  },
  {
    path: "/request",
    name: "WFH Requests",
    steps: [
      [
        "Your requests",
        "Review request dates, work hours, purpose, and status. For Approval and For Final Approval mean a decision is still pending.",
        "[data-guide-target='request-table']",
      ],
      [
        "Search requests",
        "Search by name, transaction ID, or purpose, then press Enter.",
        "[placeholder='Search requests...']",
      ],
      [
        "Filter by date",
        "Choose a date range or preset to narrow the list.",
        "[data-guide-target='request-date-filter']",
      ],
      [
        "Choose request scope",
        "Switch between My requests and All requests. The department filter appears when All requests is selected.",
        "[data-guide-target='request-owner-filter']",
      ],
      [
        "Sort the list",
        "Open a sortable column heading to sort ascending or descending.",
        "main table thead button",
      ],
      [
        "Reset filters",
        "Restore the default date range, search, owner, and department settings.",
        { selector: "main button", text: "Reset" },
      ],
      [
        "Choose visible columns",
        "Open View to show or hide columns. Keep at least one column visible.",
        { selector: "main button", text: "View" },
      ],

      [
        "Browse more requests",
        "Choose 10, 20, or 50 rows per page, then use Previous or Next to move through results.",
        "[data-guide-target='request-pagination']",
      ],
    ],
  },
  {
    path: "/laptop-assignment",
    name: "Laptop Assignments",
    steps: [
      ["Assigned laptops", "Review the employee and device details in each assignment.", "[data-guide-target='laptop-assignment-table']"],
      ["Search assignments", "Type an employee name to narrow the list.", "[data-guide-target='laptop-assignment-search']"],
    ],
  },
  {
    path: "/access-control/users",
    name: "User Access",
    steps: [
      ["Manage user access", "Review employee accounts and their access status.", "h1"],
      [
        "Find an employee",
        "Search by name, employee number, or department.",
        "[placeholder='Search name, employee no, dept...']",
      ],
      ["Update access", "Use the actions on a user row to make a change.", "main table"],
    ],
  },
  {
    path: "/access-control/roles",
    name: "Role Management",
    steps: [
      ["Manage roles", "Review the roles available in the system.", "h1"],
      ["Find a role", "Search by role name or key.", "[placeholder='Search name, key...']"],
      [
        "Create or update",
        "Choose New Role to add a role, or use a row action to edit one.",
        { selector: "main button", text: "New Role" },
      ],
    ],
  },
  {
    path: "/access-control/menus",
    name: "Menu Management",
    steps: [
      ["Manage navigation", "View the menu items available across the system.", "h1"],
      [
        "Find a menu item",
        "Search by title, path, or permission.",
        "[placeholder='Search title, path, permission...']",
      ],
      [
        "Edit the menu",
        "Choose New Menu to add navigation, or use a row action to update an item.",
        { selector: "main button", text: "New Menu" },
      ],
    ],
  },
  {
    path: "/access-control/role-assignment-rules",
    name: "Role Assignment Rules",
    steps: [
      ["Review assignment rules", "Rules help assign the right roles automatically.", "h1"],
      [
        "Create a rule",
        "Choose New Rule to set up automatic role assignment.",
        { selector: "main button", text: "New Rule" },
      ],
      [
        "Maintain your rules",
        "Review the list and use row actions to update or remove a rule.",
        "main table",
      ],
    ],
  },
];

function getGuide(pathname) {
  return (
    guides.find((guide) => pathname === guide.path || pathname.startsWith(`${guide.path}/`)) || {
      path: pathname,
      name: "System Guide",
      steps: [
        [
          "Explore this page",
          "Use the page heading and controls to find the information or action you need.",
          "main h1",
        ],
        [
          "Review the page content",
          "Browse the information and available actions on this page.",
          "main",
        ],
      ],
    }
  );
}

function getGatepassGuide(state) {
  const stepsByState = {
    loading: [
      [
        "Loading your gatepass",
        "Wait for this week's gatepass to load, then open Help again for the right steps.",
        "main",
      ],
    ],
    error: [
      [
        "Gatepass could not load",
        "Refresh the page and try again. If the problem continues, contact your administrator.",
        "[data-guide-target='gatepass-message']",
      ],
    ],
    "missing-laptop": [
      [
        "Laptop assignment needed",
        "An active laptop assignment is needed before a gatepass can be created. Contact your administrator to add one.",
        "[data-guide-target='gatepass-message']",
      ],
    ],
    "no-pass": [
      [
        "No gatepass this week",
        "A gatepass appears when you have an approved WFH schedule this week. Check your approved request and return here when one is available.",
        "[data-guide-target='gatepass-message']",
      ],
    ],
    available: [
      [
        "Review your gatepass",
        "Check the approved dates and laptop details on your weekly pass.",
        "[data-guide-target='gatepass-document']",
      ],
      [
        "Download your pass",
        "Choose Download PDF or Download image to save a copy.",
        "[data-guide-target='gatepass-exports']",
      ],
    ],
    "available-multiple-laptops": [
      [
        "Review your gatepass",
        "Check the approved dates and laptop details on your weekly pass.",
        "[data-guide-target='gatepass-document']",
      ],
      [
        "Choose a laptop",
        "Select the assigned laptop that should appear on your gatepass.",
        "#gatepass-laptop",
      ],
      [
        "Download your pass",
        "Choose Download PDF or Download image to save a copy.",
        "[data-guide-target='gatepass-exports']",
      ],
    ],
  };

  return {
    path: "/request/gatepass",
    name: "Gatepass",
    steps: stepsByState[state] || stepsByState.loading,
  };
}

function getRequestListGuide() {
  const steps = [
    [
      "Your requests",
      "Review request dates, work hours, purpose, and status. For Approval and For Final Approval mean a decision is still pending.",
      "[data-guide-target='request-table']",
    ],
    [
      "Search requests",
      "Search by name, transaction ID, or purpose, then press Enter.",
      "[placeholder='Search requests...']",
    ],
    [
      "Filter by date",
      "Choose a date range or preset to narrow the list.",
      "[data-guide-target='request-date-filter']",
    ],
  ];

  if (document.querySelector("[data-guide-target='request-owner-filter']")) {
    steps.push([
      "Choose request scope",
      "Switch between My requests and All requests. When All requests is selected, the department filter appears.",
      "[data-guide-target='request-owner-filter']",
    ]);
  }

  if (document.querySelector("[data-guide-target='request-department-filter']")) {
    steps.push([
      "Filter by department",
      "Choose a department to focus on its requests, or leave All Departments selected.",
      "[data-guide-target='request-department-filter']",
    ]);
  }

  steps.push(
    [
      "Sort the list",
      "Open a sortable column heading to sort ascending or descending.",
      "main table thead button",
    ],
    [
      "Choose visible columns",
      "Open View to show or hide columns. Keep at least one column visible.",
      { selector: "main button", text: "View" },
    ],
    [
      "Reset filters",
      "Restore the default date range, search, owner, and department settings.",
      { selector: "main button", text: "Reset" },
    ],
    [
      "Browse more requests",
      "Choose 10, 20, or 50 rows per page, then use Previous or Next to move through results.",
      "[data-guide-target='request-pagination']",
    ],
  );

  return { path: "/request", name: "WFH Requests", steps };
}

function getApprovalsGuide(state) {
  const stepsByState = {
    loading: [
      ["Loading assigned requests", "Wait for the approval list to load, then open Help again for the full guide.", "[data-guide-target='approval-loading']"],
    ],
    error: [
      ["Approvals could not load", "Choose Retry to reload your assigned approval requests.", { selector: "[data-guide-target='approvals-error'] button", text: "Retry" }],
    ],
    empty: [
      ["No assigned requests", "Requests waiting for your approval appear here. Search and filters can narrow the list when requests are available.", "[data-guide-target='approval-table']"],
      ["Search requests", "Find a request by transaction ID, employee, or purpose.", "[data-guide-target='approval-search']"],
      ["Filter by request date", "Choose a date range or a preset to focus on requests from a specific period.", "[data-guide-target='approval-date-filter']"],
      ["Filter by status", "Show all statuses, requests awaiting approval, approved requests, or cancelled requests.", "[data-guide-target='approval-status-filter']"],
      ["Browse pages", "Use Previous and Next to move through the assigned requests.", "[data-guide-target='approval-pagination']"],
      ["Return to requests", "Open the full WFH request list from here.", "[data-guide-target='approvals-back-link']"],
    ],
    "no-actions": [
      ["Review assigned requests", "Check each request's employee, dates, purpose, and status. For Approval and For Final Approval indicate the approval stage.", "[data-guide-target='approval-table']"],
      ["Search requests", "Find a request by transaction ID, employee, or purpose.", "[data-guide-target='approval-search']"],
      ["Filter by request date", "Choose a date range or a preset to focus on requests from a specific period.", "[data-guide-target='approval-date-filter']"],
      ["Filter by status", "Show only the statuses you need to review.", "[data-guide-target='approval-status-filter']"],
      ["No action is available yet", "Approve buttons appear only for requests assigned to your current approval level.", "[data-guide-target='approval-table']"],
      ["Browse pages", "Use Previous and Next to move through the assigned requests.", "[data-guide-target='approval-pagination']"],
      ["Return to requests", "Open the full WFH request list from here.", "[data-guide-target='approvals-back-link']"],
    ],
    actionable: [
      ["Review assigned requests", "Check the employee, requested dates, purpose, and status before deciding. For Approval and For Final Approval show the current stage.", "[data-guide-target='approval-table']"],
      ["Search requests", "Find a request by transaction ID, employee, or purpose.", "[data-guide-target='approval-search']"],
      ["Filter by request date", "Choose a date range or preset to focus on requests from a specific period.", "[data-guide-target='approval-date-filter']"],
      ["Filter by status", "Show all statuses, requests awaiting approval, approved requests, or cancelled requests.", "[data-guide-target='approval-status-filter']"],
      ["Select requests", "Select eligible rows individually or use the header checkbox to select all approvable requests on this page. Selecting multiple reveals bulk approval.", "[data-guide-target='approval-select-all']"],
      ["Approve a request", "Approve appears only when a request is assigned to your current approval level. It opens a confirmation showing the status after approval.", "[data-guide-target='approval-row-action']"],
      ["Approve selected requests", "After selecting more than one eligible request, use the bulk Approve button. Review every request and its resulting status in the confirmation before approving.", "[data-guide-target='approval-bulk-action']"],
      ["Browse pages", "Use Previous and Next to move through assigned requests. Changing pages clears your selections.", "[data-guide-target='approval-pagination']"],
      ["Return to requests", "Open the full WFH request list from here.", "[data-guide-target='approvals-back-link']"],
    ],
  };

  const actionableState = state === "actionable" || state === "actionable-bulk";
  const steps = actionableState
    ? stepsByState.actionable.map((step) => [...step])
    : stepsByState[state] || stepsByState.loading;
  if (state === "actionable") {
    const selectionStep = steps.find(([title]) => title === "Select requests");
    if (selectionStep) {
      selectionStep[1] = "Select an eligible request with its checkbox. The header checkbox selects all approvable requests on this page.";
    }
  }
  if (actionableState && !document.querySelector("[data-guide-target='approval-bulk-action']")) {
    return {
      path: "/request/approvals",
      name: "Request Approvals",
      steps: steps.filter(([title]) => title !== "Approve selected requests"),
    };
  }

  return {
    path: "/request/approvals",
    name: "Request Approvals",
    steps,
  };
}

function getAttendanceGuide(state) {
  const stepsByState = {
    loading: [
      ["Loading attendance", "Wait for today's attendance to load, then open Help again for the full guide.", "main"],
    ],
    error: [
      ["Attendance could not load", "Refresh the page to try again. Attendance actions are unavailable until today's record loads.", "[data-guide-target='attendance-error']"],
    ],
    ready: [
      ["Ready to start", "Your approved schedule allows you to record your start time.", "[data-guide-target='attendance-status']"],
      ["Time in", "Choose Time in, review the confirmation, then confirm to record your start time.", "[data-guide-target='attendance-time-in']"],
    ],
    "in-progress": [
      ["Your day is in progress", "Your start time is recorded. Time out when you finish work.", "[data-guide-target='attendance-status']"],
      ["Time out and add a work note", "Choose Time out, enter your accomplishments in the form, then confirm to save your end time and note.", "[data-guide-target='attendance-time-out']"],
    ],
    complete: [
      ["Attendance complete", "Both your start and finish times have been recorded for today.", "[data-guide-target='attendance-status']"],
    ],
    unavailable: [
      ["Attendance unavailable", "No approved work from home schedule is available for today, so punch actions are hidden.", "[data-guide-target='attendance-status']"],
    ],
  };

  const steps = [...(stepsByState[state] || stepsByState.loading)];
  if (state === "loading") return { path: "/attendance", name: "Attendance", steps };
  if (state === "error") {
    steps.push(["View attendance logs", "Open your attendance history for earlier days.", "[data-guide-target='attendance-logs-link']"]);
    return { path: "/attendance", name: "Attendance", steps };
  }

  if (state !== "loading" && state !== "error" && document.querySelector("[data-guide-target='attendance-error']")) {
    steps.unshift([
      "Attendance refresh issue",
      "The latest attendance refresh failed. The page may be showing saved data; refresh to check for updates.",
      "[data-guide-target='attendance-error']",
    ]);
  }

  steps.push(
    ["Recorded times", "Review the time-in and time-out entries saved for today.", "[data-guide-target='attendance-recorded-times']"],
    ["Planned hours", "Check today's planned hours. If none are listed, no hours are scheduled for today. Listed hours are for reference.", "[data-guide-target='attendance-planned-hours']"],
    ["View attendance logs", "Open your attendance history for earlier days.", "[data-guide-target='attendance-logs-link']"],
  );

  return { path: "/attendance", name: "Attendance", steps };
}

function getAttendanceLogsGuide(state) {
  if (state === "loading") {
    return {
      path: "/attendance/logs",
      name: "Attendance Logs",
      steps: [["Loading attendance logs", "Wait for the log to load, then open Help again for the full guide.", "[data-guide-target='attendance-logs-table']"]],
    };
  }
  if (state === "error") {
    return {
      path: "/attendance/logs",
      name: "Attendance Logs",
      steps: [["Attendance logs could not load", "Refresh the page to try again.", "[data-guide-target='attendance-logs-error']"]],
    };
  }

  const steps = [
    [
      state === "empty" ? "No punches in this view" : "Review punch history",
      state === "empty"
        ? "No attendance punches match the current filters. Adjust or reset filters to broaden the results."
        : "Review employee, department, date, punch type, time, remarks, and accomplishments. Admins also see the employee number.",
      "[data-guide-target='attendance-logs-table']",
    ],
    ["Search attendance logs", "Search by employee or record details, then press Enter.", "[placeholder='Search attendance logs...']"],
    ["Filter by date", "Choose a date range or preset. The page starts with this month's records.", "[data-guide-target='attendance-logs-date-filter']"],
  ];

  if (document.querySelector("[data-guide-target='attendance-logs-scope-filter']")) {
    steps.push([
      "Choose whose logs to view",
      "Switch between My Logs and All Logs. The department filter appears when All Logs is selected.",
      "[data-guide-target='attendance-logs-scope-filter']",
    ]);
  }

  if (document.querySelector("[data-guide-target='attendance-logs-department-filter']")) {
    steps.push([
      "Filter by department",
      "Choose a department to focus the log, or leave All departments selected.",
      "[data-guide-target='attendance-logs-department-filter']",
    ]);
  }

  steps.push(
    ["Sort the log", "Open a sortable column heading to sort ascending or descending.", "main table thead button"],
    ["Choose visible columns", "Open View to show or hide columns in the table.", { selector: "main button", text: "View" }],
    ["Reset filters", "Clear search and the date range, and return to My Logs and All departments.", { selector: "main button", text: "Reset" }],
    ["Browse the results", "Choose 10, 25, 50, or 100 rows per page. Use the page buttons to move through the log.", "[data-guide-target='attendance-logs-pagination']"],
  );

  return { path: "/attendance/logs", name: "Attendance Logs", steps };
}

function getLaptopAssignmentGuide(state) {
  const stepsByState = {
    loading: [
      ["Loading assignments", "Wait for the assignment list to load, then open Help again for the full guide.", "[data-guide-target='laptop-assignment-loading']"],
    ],
    error: [
      ["Assignments could not load", "Refresh the page to try again.", "[data-guide-target='laptop-assignment-error']"],
    ],
    empty: [
      ["No assignments yet", "Add a laptop assignment to see it in this list and make it available for gatepasses.", "[data-guide-target='laptop-assignment-table']"],
      ["Search assignments", "Type an employee name to find matching assignments.", "[data-guide-target='laptop-assignment-search']"],
      ["Add an assignment", "Select an employee and enter a control number, model, and serial number. Operating system is optional. Review the confirmation before saving.", "[data-guide-target='laptop-add-assignment']"],
    ],
    available: [
      ["Assigned laptops", "Review each employee's control number, model, serial number, and operating system.", "[data-guide-target='laptop-assignment-table']"],
      ["Search assignments", "Type an employee name to narrow the list as you enter text.", "[data-guide-target='laptop-assignment-search']"],
      ["Sort the list", "Select a column heading to sort its values in ascending or descending order.", "main table thead button"],
      ["Browse pages", "Use Previous and Next to move through the assignments.", "[data-guide-target='laptop-assignment-pagination']"],
      ["Add an assignment", "Select an employee and enter a control number, model, and serial number. Operating system is optional. Review the confirmation before saving.", "[data-guide-target='laptop-add-assignment']"],
      ["View details", "Choose the eye button in a row to view the employee and laptop details. Close the dialog when you are done.", "button[aria-label^='View ']"],
      ["Edit an assignment", "Choose the pencil button to update a record. Save changes opens a review step; go Back to adjust it or confirm to save.", "button[aria-label^='Edit ']"],
      ["Delete an assignment", "Choose the trash button to review the deletion. Confirming removes the assignment from this list and from gatepasses.", "button[aria-label^='Delete ']"],
    ],
  };

  let steps = stepsByState[state] || stepsByState.loading;
  if (state === "available" && !document.querySelector("button[aria-label^='View ']")) {
    steps = steps.filter(([title]) => !["View details", "Edit an assignment", "Delete an assignment"].includes(title));
  }

  return { path: "/laptop-assignment", name: "Laptop Assignments", steps };
}

function getDashboardGuide(state) {
  if (state === "loading") {
    return {
      path: "/dashboard",
      name: "Dashboard",
      steps: [["Loading schedules", "Wait for the schedule calendar to load, then open Help again for the full guide.", "[data-guide-target='dashboard-calendar-loading']"]],
    };
  }
  if (state === "error") {
    return {
      path: "/dashboard",
      name: "Dashboard",
      steps: [["Schedules could not load", "Refresh the page to try again.", "[data-guide-target='dashboard-calendar-error']"]],
    };
  }

  const steps = [
    ["WFH Dashboard", "Use the schedule calendar and daily summary to review work-from-home activity.", "[data-guide-target='dashboard-heading']"],
    [
      state === "empty" ? "No schedules in this view" : "Schedule overview",
      state === "empty"
        ? document.querySelector("[data-guide-target='dashboard-department-filter']")
          ? "No work-from-home schedules appear for this period. Change the dates or department filter to look elsewhere."
          : "No work-from-home schedules appear for this period. Use the calendar controls to look at another period."
        : "Browse the calendar to see work-from-home and onsite schedules for your account.",
      "[data-guide-target='dashboard-calendar-view']",
    ],
  ];

  if (document.querySelector("[data-guide-target='dashboard-department-filter']")) {
    steps.push([
      "Filter by department",
      "Choose a department or All departments to change which schedules appear.",
      "[data-guide-target='dashboard-department-filter']",
    ]);
  }

  steps.push(
    ["Move through dates", "Use the arrows to move one year, month, week, or day at a time. Choose Today to return to the current date.", "[data-guide-target='dashboard-calendar-navigation']"],
    ["Change calendar view", "Switch between Year, Month, Week, and Day views. In Year view, select a month or date to open it.", "[data-guide-target='dashboard-calendar-view-switcher']"],
    ["Select a date", "In Year or Month view, select a date to update the daily summary. In Week or Day view, use the arrows to move the selected date.", "[data-guide-target='dashboard-calendar-view']"],
    ["Read the daily summary", "These cards show the total people scheduled, split into WFH and onsite, for the selected date.", "[data-guide-target='dashboard-daily-summary']"],
  );

  if (document.querySelector("[data-guide-target='dashboard-calendar-sidebar-toggle']")?.getClientRects().length) {
    steps.push([
      "Show or hide calendar tools",
      "Toggle the calendar tools panel to show or hide its mini calendar and upcoming schedules.",
      "[data-guide-target='dashboard-calendar-sidebar-toggle']",
    ]);
  }

  if (document.querySelector("[data-guide-target='dashboard-calendar-sidebar']")?.getClientRects().length) {
    steps.push([
      "Use the mini calendar and upcoming list",
      "Choose a date in the mini calendar or select an upcoming schedule to jump to it.",
      "[data-guide-target='dashboard-calendar-sidebar']",
    ]);
  }

  if (state === "available") {
    steps.push([
      "Open schedule details",
      "Select a schedule in the calendar to view its date and hours.",
      "[data-guide-target='dashboard-calendar-view']",
    ]);
  }

  return { path: "/dashboard", name: "Dashboard", steps };
}

function findTarget(targetSpec) {
  let candidates = [];
  try {
    candidates = [
      ...document.querySelectorAll(
        typeof targetSpec === "string" ? targetSpec : targetSpec.selector,
      ),
    ];
  } catch {
    /* Use the page fallback when a selector is unavailable. */
  }

  const target = candidates.find((element) => {
    if (!element.getClientRects().length) return false;
    if (typeof targetSpec === "string" || !targetSpec.text) return true;
    const labels = Array.isArray(targetSpec.text) ? targetSpec.text : [targetSpec.text];
    const content = [
      element.innerText,
      element.getAttribute("aria-label"),
      element.getAttribute("placeholder"),
      element.getAttribute("title"),
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    return labels.some((label) => content.includes(label.toLowerCase()));
  });

  return target || document.querySelector("main h1") || document.querySelector("main");
}

export default function InteractiveGuide() {
  const pathname = usePathname() || "/dashboard";
  return <GuideWalkthrough key={pathname} pathname={pathname} />;
}

function GuideWalkthrough({ pathname }) {
  const guide = useMemo(() => getGuide(pathname), [pathname]);
  const { collapsed, isMobile, setGuideActive } = useSidebar();
  const [startedGuide, setStartedGuide] = useState(null);
  const [stepIndex, setStepIndex] = useState(-1);
  const [targetRect, setTargetRect] = useState(null);
  const helpButtonRef = useRef(null);
  const dialogRef = useRef(null);
  const active = stepIndex >= 0;
  const currentGuide = startedGuide || guide;
  const step = currentGuide.steps[stepIndex];

  useEffect(() => {
    if (!active) return undefined;
    return () => setGuideActive(false);
  }, [active, setGuideActive]);

  const close = useCallback(() => {
    setStepIndex(-1);
    setGuideActive(false);
    window.requestAnimationFrame(() => helpButtonRef.current?.focus());
  }, [setGuideActive]);
  const updateTarget = useCallback(() => {
    if (!active || !step) return;
    const target = findTarget(step[2]);
    if (target) {
      target.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
      const rect = target.getBoundingClientRect();
      setTargetRect({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
    } else setTargetRect(null);
  }, [active, step]);

  const measureTarget = useCallback(() => {
    if (!active || !step) return;
    const target = findTarget(step[2]);
    if (target) {
      const rect = target.getBoundingClientRect();
      setTargetRect({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
    } else setTargetRect(null);
  }, [active, step]);

  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setTimeout(updateTarget, 80);
    const focusTimer = window.setTimeout(
      () => dialogRef.current?.querySelector("button")?.focus(),
      100,
    );
    window.addEventListener("resize", measureTarget);
    window.addEventListener("scroll", measureTarget, true);
    const keyHandler = (event) => {
      if (event.key === "Escape") {
        close();
      }
      if (event.key === "Tab") {
        const controls = [...(dialogRef.current?.querySelectorAll("button:not([disabled])") || [])];
        const first = controls[0];
        const last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
      if (
        event.target instanceof HTMLElement &&
        !event.target.isContentEditable &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)
      ) {
        if (event.key === "ArrowRight")
          setStepIndex((current) => Math.min(current + 1, currentGuide.steps.length - 1));
        if (event.key === "ArrowLeft") setStepIndex((current) => Math.max(current - 1, 0));
      }
    };
    document.addEventListener("keydown", keyHandler);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(focusTimer);
      window.removeEventListener("resize", measureTarget);
      window.removeEventListener("scroll", measureTarget, true);
      document.removeEventListener("keydown", keyHandler);
    };
  }, [active, close, currentGuide.steps.length, measureTarget, updateTarget]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (!targetRect) {
      dialog.style.removeProperty("top");
      dialog.style.removeProperty("left");
      dialog.style.removeProperty("transform");
      dialog.style.removeProperty("translate");
      return;
    }

    const margin = 16;
    const gap = 14;
    const dialogRect = dialog.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = document.documentElement.clientHeight;
    const belowTop = targetRect.top + targetRect.height + gap;
    const aboveTop = targetRect.top - dialogRect.height - gap;
    const spaceBelow = viewportHeight - belowTop - margin;
    const spaceAbove = targetRect.top - gap - margin;
    const placeBelow = spaceBelow >= dialogRect.height || spaceBelow >= spaceAbove;
    const preferredTop = placeBelow ? belowTop : aboveTop;
    const top = Math.max(
      margin,
      Math.min(viewportHeight - dialogRect.height - margin, preferredTop),
    );
    const targetCenter = targetRect.left + targetRect.width / 2;
    const maxLeft = viewportWidth - dialogRect.width - margin;
    const sidebarWidth = collapsed ? 80 : 260;
    const minLeft = isMobile || viewportWidth < 768 ? margin : sidebarWidth + margin;
    const left = Math.max(
      Math.min(minLeft, maxLeft),
      Math.min(maxLeft, targetCenter - dialogRect.width / 2),
    );

    dialog.style.top = `${top}px`;
    dialog.style.left = `${left}px`;
    dialog.style.transform = "none";
    dialog.style.translate = "none";
  }, [active, collapsed, isMobile, stepIndex, targetRect]);

  const start = () => {
    const state = document.querySelector("[data-guide-state]")?.getAttribute("data-guide-state");
    const nextGuide =
      pathname === "/dashboard"
        ? getDashboardGuide(state)
        : pathname === "/attendance"
        ? getAttendanceGuide(state)
        : pathname === "/attendance/logs"
          ? getAttendanceLogsGuide(state)
          : pathname === "/laptop-assignment"
            ? getLaptopAssignmentGuide(state)
        : pathname === "/request/gatepass"
        ? getGatepassGuide(state)
        : pathname === "/request"
          ? getRequestListGuide()
          : pathname === "/request/approvals"
            ? getApprovalsGuide(state)
          : guide;
    setStartedGuide(nextGuide);
    setStepIndex(0);
    setGuideActive(true);
  };
  const next = () =>
    stepIndex === currentGuide.steps.length - 1 ? close() : setStepIndex((current) => current + 1);

  return (
    <>
      <Button
        ref={helpButtonRef}
        type="button"
        variant="outline"
        size="sm"
        onClick={start}
        aria-label={`Help: start ${guide.name} guide`}
        className="gap-2"
      >
        <CircleHelp className="size-4" /> <span className="hidden sm:inline">Help</span>
      </Button>
      {active && createPortal(
        <div className="fixed inset-0 z-[60]" role="presentation">
          <div className="absolute inset-0 bg-transparent" onClick={close} />
          {!targetRect && <div className="absolute inset-0 bg-slate-950/60" />}
          {targetRect && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed rounded-lg ring-2 ring-primary ring-offset-2 ring-offset-white transition-all duration-200 dark:ring-offset-slate-950"
              style={{ ...targetRect, zIndex: 61, boxShadow: "0 0 0 9999px rgba(2, 6, 23, .62)" }}
            />
          )}
          <section
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="guide-title"
            aria-describedby="guide-description"
            className="fixed top-1/2 left-1/2 z-[62] max-h-[calc(100dvh-2rem)] w-[min(340px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-border bg-card p-5 text-card-foreground shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                {currentGuide.name} · Step {stepIndex + 1} of {currentGuide.steps.length}
              </p>
              <button
                type="button"
                onClick={close}
                aria-label="Close guide"
                className="rounded-md p-1 text-muted-foreground hover:bg-accent"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${((stepIndex + 1) / currentGuide.steps.length) * 100}%` }}
              />
            </div>
            <h2 id="guide-title" aria-live="polite" className="text-base font-semibold">
              {step[0]}
            </h2>
            <p
              id="guide-description"
              className="mt-1.5 text-sm leading-relaxed text-muted-foreground"
            >
              {step[1]}
            </p>
            <div className="mt-5 flex items-center justify-between gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={close}>
                Skip
              </Button>
              <div className="flex gap-2">
                {stepIndex > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setStepIndex((current) => current - 1)}
                  >
                    Back
                  </Button>
                )}
                <Button type="button" size="sm" onClick={next}>
                  {stepIndex === currentGuide.steps.length - 1 ? "Finish" : "Next"}
                </Button>
              </div>
            </div>
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}
