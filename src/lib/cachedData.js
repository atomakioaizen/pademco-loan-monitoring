import { db } from "@/lib/db";
import { computeLoanEarnings } from "@/lib/penalty";

// Fast in-memory server cache (works in both `next dev` and warm Vercel serverless instances)
// Eliminates repeated 700KB+ Postgres wire transfers over the network when switching tabs.
const memCache = (globalThis.__pademcoMemCache ??= new Map());

async function withMemCache(key, ttlMs, tags, fetcher) {
  const now = Date.now();
  const cached = memCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }
  const value = await fetcher();
  memCache.set(key, { value, expiresAt: now + ttlMs, tags });
  return value;
}

export function invalidateCacheTags(tags = []) {
  if (!tags || tags.length === 0) {
    memCache.clear();
    return;
  }
  const tagSet = new Set(tags);
  for (const [key, entry] of memCache.entries()) {
    if (entry.tags?.some((t) => tagSet.has(t))) {
      memCache.delete(key);
    }
  }
}

export async function getCachedSessionUser(userId) {
  if (!userId) return null;
  return withMemCache(`session-user:${userId}`, 60 * 1000, ["users"], () =>
    db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        name: true,
        role: true,
        status: true,
        employeeId: true,
      },
    })
  );
}

export async function getCachedOffices() {
  return withMemCache("offices", 5 * 60 * 1000, ["offices"], () =>
    db.office.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    })
  );
}

export async function getCachedEmployeesDropdown() {
  return withMemCache("employees-dropdown", 60 * 1000, ["employees"], () =>
    db.employee.findMany({
      select: {
        id: true,
        employeeId: true,
        fullName: true,
        officeId: true,
        position: true,
        status: true,
        office: { select: { id: true, name: true } },
        user: { select: { role: true, status: true } },
      },
      orderBy: { fullName: "asc" },
    })
  );
}

export async function getCachedSystemSettings() {
  return withMemCache("system-settings", 5 * 60 * 1000, ["settings"], () =>
    db.systemSetting.findMany({
      select: { key: true, value: true },
    })
  );
}

export async function getCachedBookkeeperConsoleData(showAll = false) {
  return withMemCache(
    `bookkeeper-console:${showAll ? "all" : "unpaid"}`,
    120 * 1000,
    ["bookkeeper", "old-loans", "loans", "employees"],
    async () => {
      const [employees, oldLoans, requests, activeLoans, approvalAuditLogs] = await Promise.all([
        db.employee.findMany({
          where: {
            status: "ACTIVE",
            user: { role: "VIEWER", status: "APPROVED" },
          },
          select: {
            id: true,
            employeeId: true,
            fullName: true,
            officeId: true,
            position: true,
            status: true,
            office: { select: { id: true, name: true } },
          },
          orderBy: { fullName: "asc" },
        }),
        db.oldLoan.findMany({
          where: showAll ? {} : { unpaidBalance: { gt: 0 } },
          select: {
            id: true,
            employeeId: true,
            ticketDate: true,
            checkNumber: true,
            payeeName: true,
            drAmount: true,
            markupAmount: true,
            totalTicketAmount: true,
            penaltyAmount: true,
            paymentDateStr: true,
            orNumber: true,
            baggageFee: true,
            paidTotal: true,
            unpaidBalance: true,
            totalOldLoans: true,
            estimatedAmount: true,
            dateSince: true,
            remarks: true,
            createdAt: true,
            employee: {
              select: {
                id: true,
                employeeId: true,
                fullName: true,
                officeId: true,
                position: true,
                office: { select: { id: true, name: true } },
              },
            },
            payments: {
              select: {
                id: true,
                amount: true,
                paymentType: true,
                remarks: true,
                receiptNumber: true,
                createdAt: true,
                paidBy: { select: { id: true, name: true, username: true } },
              },
              orderBy: { createdAt: "desc" },
            },
          },
          orderBy: { unpaidBalance: "desc" },
        }),
        db.oldLoanRequest.findMany({
          include: {
            employee: {
              select: {
                id: true,
                employeeId: true,
                fullName: true,
                office: { select: { id: true, name: true } },
              },
            },
            requestedBy: { select: { id: true, name: true, username: true, role: true } },
            reviewedBy: { select: { id: true, name: true, username: true, role: true } },
          },
          orderBy: { createdAt: "desc" },
        }),
        db.loan.findMany({
          where: { remainingBalance: { gt: 0 } },
          include: {
            booking: {
              include: {
                employee: {
                  select: {
                    id: true,
                    employeeId: true,
                    fullName: true,
                    office: { select: { id: true, name: true } },
                  },
                },
                airline: { select: { id: true, name: true } },
                bookedBy: { select: { id: true, name: true, username: true } },
              },
            },
            payments: {
              include: { cashier: { select: { id: true, name: true, username: true } } },
              orderBy: { paymentDate: "desc" },
            },
          },
          orderBy: { createdAt: "desc" },
        }),
        db.auditLog.findMany({
          where: {
            resource: { in: ["BOOKING", "LOAN"] },
            action: { in: ["CREATE", "UPDATE", "DELETE"] },
          },
          include: { user: { select: { id: true, name: true, username: true, role: true } } },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
      ]);

      return { employees, oldLoans, requests, activeLoans, approvalAuditLogs };
    }
  );
}

export async function getCachedUnpaidScheduleOldLoans(
  officeFilter,
  employeeFilter,
  fromDateStr,
  toDateStr,
  sortOrder
) {
  const key = `reports-old-loans:${officeFilter}:${employeeFilter}:${fromDateStr}:${toDateStr}:${sortOrder}`;
  return withMemCache(key, 120 * 1000, ["old-loans"], async () => {
    const dateFilter = {};
    if (fromDateStr) dateFilter.gte = new Date(fromDateStr);
    if (toDateStr) {
      const end = new Date(toDateStr);
      end.setHours(23, 59, 59, 999);
      dateFilter.lte = end;
    }

    // Only fetch UNPAID old loans with lean fields (~35KB instead of 764KB / 24s!)
    return db.oldLoan.findMany({
      where: {
        unpaidBalance: { gt: 0 },
        AND: [
          officeFilter ? { employee: { officeId: officeFilter } } : {},
          employeeFilter ? { employeeId: employeeFilter } : {},
          fromDateStr || toDateStr ? { createdAt: dateFilter } : {},
        ],
      },
      select: {
        id: true,
        drAmount: true,
        markupAmount: true,
        totalTicketAmount: true,
        estimatedAmount: true,
        penaltyAmount: true,
        baggageFee: true,
        paidTotal: true,
        unpaidBalance: true,
        paymentDateStr: true,
        orNumber: true,
        ticketDate: true,
        dateSince: true,
        createdAt: true,
        employee: {
          select: {
            id: true,
            fullName: true,
          },
        },
        payments: {
          select: { amount: true, createdAt: true, receiptNumber: true },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { createdAt: sortOrder === "asc" ? "asc" : "desc" },
    });
  });
}

export async function getCachedAdminDashboardData(role) {
  return withMemCache(
    `admin-dashboard:${role}`,
    60 * 1000,
    ["dashboard", "loans", "old-loans", "payments", "users"],
    async () => {
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);
      const endOfMonth = new Date();
      endOfMonth.setMonth(endOfMonth.getMonth() + 1);
      endOfMonth.setDate(0);
      endOfMonth.setHours(23, 59, 59, 999);

      const [
        activeLoansCount,
        fullyPaidCount,
        overdueCount,
        outstandingBalanceAgg,
        totalCollectionsAgg,
        dueThisMonthCount,
        employeesWithLoansCount,
        interestRateSetting,
        allLoans,
        allPayments,
        pendingUsers,
        oldLoans,
        pendingBookingRequests,
      ] = await Promise.all([
        db.loan.count({ where: { status: "ACTIVE", booking: { isArchived: false } } }),
        db.loan.count({ where: { status: "FULLY_PAID", booking: { isArchived: false } } }),
        db.loan.count({ where: { status: "OVERDUE", booking: { isArchived: false } } }),
        db.loan.aggregate({
          _sum: { remainingBalance: true },
          where: { remainingBalance: { gt: 0 }, booking: { isArchived: false } },
        }),
        db.payment.aggregate({
          _sum: { amountPaid: true },
          where: { loan: { booking: { isArchived: false } } },
        }),
        db.loan.count({
          where: {
            dueDate: { gte: startOfMonth, lte: endOfMonth },
            remainingBalance: { gt: 0 },
            booking: { isArchived: false },
          },
        }),
        db.employee.count({ where: { bookings: { some: { isArchived: false } } } }),
        db.systemSetting.findUnique({ where: { key: "interest_rate" }, select: { value: true } }),
        db.loan.findMany({
          where: { booking: { isArchived: false } },
          include: {
            booking: {
              include: {
                employee: {
                  select: {
                    id: true,
                    employeeId: true,
                    fullName: true,
                    officeId: true,
                    office: { select: { id: true, name: true } },
                  },
                },
                airline: { select: { id: true, name: true } },
                bookedBy: { select: { id: true, name: true, username: true } },
              },
            },
            payments: { include: { cashier: { select: { id: true, name: true, username: true } } } },
          },
          orderBy: { createdAt: "desc" },
        }),
        db.payment.findMany({
          include: {
            cashier: { select: { id: true, name: true, username: true } },
            loan: {
              include: {
                booking: {
                  include: {
                    employee: {
                      select: {
                        id: true,
                        employeeId: true,
                        fullName: true,
                        office: { select: { id: true, name: true } },
                      },
                    },
                    airline: { select: { id: true, name: true } },
                  },
                },
              },
            },
          },
          orderBy: { paymentDate: "desc" },
        }),
        role === "ADMIN"
          ? db.user.findMany({
              where: { status: "PENDING" },
              select: {
                id: true,
                username: true,
                name: true,
                role: true,
                status: true,
                createdAt: true,
                employee: {
                  select: {
                    id: true,
                    employeeId: true,
                    fullName: true,
                    office: { select: { id: true, name: true } },
                  },
                },
              },
              orderBy: { createdAt: "desc" },
            })
          : Promise.resolve([]),
        // Only fetch UNPAID old loans with lean fields (~25KB instead of 764KB / 24s!)
        db.oldLoan.findMany({
          where: { unpaidBalance: { gt: 0 } },
          select: {
            id: true,
            unpaidBalance: true,
            totalTicketAmount: true,
            estimatedAmount: true,
            dateSince: true,
            remarks: true,
            createdAt: true,
            employee: {
              select: {
                id: true,
                employeeId: true,
                fullName: true,
                officeId: true,
                office: { select: { id: true, name: true } },
              },
            },
            encodedBy: { select: { id: true, name: true } },
          },
          orderBy: { unpaidBalance: "desc" },
        }),
        role === "BOOKKEEPER" || role === "ADMIN"
          ? db.oldLoanRequest.findMany({
              where: { status: "PENDING" },
              include: {
                employee: {
                  select: {
                    id: true,
                    employeeId: true,
                    fullName: true,
                    office: { select: { id: true, name: true } },
                  },
                },
                requestedBy: { select: { id: true, name: true, username: true } },
              },
              orderBy: { createdAt: "desc" },
            })
          : Promise.resolve([]),
      ]);

      const defaultPenaltyRate = parseFloat(interestRateSetting?.value || "1.00") || 1;

      const earningsBreakdown = allLoans.reduce(
        (acc, loan) => {
          const e = computeLoanEarnings(loan, defaultPenaltyRate);
          acc.totalLoanPrincipal += e.totalLoan;
          acc.totalNetBaseFare += e.netBaseFare;
          acc.totalDeclaredMarkup += e.coopMarkup;
          acc.realizedMarkup += e.realizedMarkup;
          acc.pendingMarkup += e.pendingMarkup;
          acc.totalBaggageDeclared += e.baggageCharge;
          acc.collectedPenalties += e.paidPenalty;
          acc.accruedUnpaidPenalties += e.accruedPenalty;
          acc.realizedEarnings += e.realizedEarnings;
          acc.projectedTotalEarnings += e.projectedTotalEarnings;
          return acc;
        },
        {
          totalLoanPrincipal: 0,
          totalNetBaseFare: 0,
          totalDeclaredMarkup: 0,
          realizedMarkup: 0,
          pendingMarkup: 0,
          totalBaggageDeclared: 0,
          collectedPenalties: 0,
          accruedUnpaidPenalties: 0,
          realizedEarnings: 0,
          projectedTotalEarnings: 0,
        }
      );

      for (const k of Object.keys(earningsBreakdown)) {
        earningsBreakdown[k] = Math.round(earningsBreakdown[k] * 100) / 100;
      }

      return {
        activeLoansCount,
        fullyPaidCount,
        overdueCount,
        totalOutstandingBalance: outstandingBalanceAgg._sum.remainingBalance || 0,
        totalCollections: totalCollectionsAgg._sum.amountPaid || 0,
        dueThisMonthCount,
        employeesWithLoansCount,
        totalProfit: earningsBreakdown.realizedEarnings,
        earningsBreakdown,
        defaultPenaltyRate,
        allLoans,
        allPayments,
        pendingUsers,
        oldLoans,
        pendingBookingRequests,
      };
    }
  );
}

export async function getCachedBookingsPageData() {
  return withMemCache(
    "bookings-page",
    120 * 1000,
    ["bookings", "loans", "old-loans", "employees", "settings", "ticket-requests"],
    async () => {
      const [
        settingsList,
        employees,
        activeBookings,
        airlines,
        bookings,
        oldLoans,
        oldLoanRequests,
        ticketRequests,
        agents,
      ] = await Promise.all([
        db.systemSetting.findMany({ select: { key: true, value: true } }),
        db.employee.findMany({
          where: {
            status: "ACTIVE",
            user: { role: "VIEWER", status: "APPROVED" },
          },
          select: {
            id: true,
            employeeId: true,
            fullName: true,
            officeId: true,
            position: true,
            contactNumber: true,
            birthDate: true,
            gender: true,
            email: true,
            status: true,
            office: { select: { id: true, name: true } },
          },
          orderBy: { fullName: "asc" },
        }),
        db.booking.findMany({
          where: {
            isArchived: false,
            loan: { status: { not: "FULLY_PAID" } },
          },
          select: { employeeId: true, flightCount: true },
        }),
        db.airline.findMany({
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        }),
        db.booking.findMany({
          where: { isArchived: false },
          include: {
            employee: {
              select: {
                id: true,
                employeeId: true,
                fullName: true,
                office: { select: { id: true, name: true } },
              },
            },
            airline: { select: { id: true, name: true } },
            loan: true,
            histories: { orderBy: { createdAt: "desc" } },
          },
          orderBy: { createdAt: "desc" },
        }),
        db.oldLoan.findMany({
          where: { unpaidBalance: { gt: 0 } },
          select: {
            employeeId: true,
            payeeName: true,
            unpaidBalance: true,
            ticketDate: true,
            dateSince: true,
            employee: { select: { fullName: true } },
          },
        }),
        db.oldLoanRequest.findMany({
          select: { employeeId: true, status: true, remarks: true },
        }),
        db.ticketRequest.findMany({
          include: {
            employee: {
              select: {
                id: true,
                employeeId: true,
                fullName: true,
                birthDate: true,
                contactNumber: true,
                email: true,
                office: { select: { name: true } },
              },
            },
            assignedAgent: { select: { id: true, name: true, username: true } },
            booking: {
              select: {
                id: true,
                referenceNumber: true,
                ticketCost: true,
                travelDate: true,
                airline: { select: { name: true } },
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 150,
        }),
        db.user.findMany({
          where: { role: "AGENT", status: "APPROVED" },
          select: { id: true, name: true, username: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        }),
      ]);

      return {
        settingsList,
        employees,
        activeBookings,
        airlines,
        bookings,
        oldLoans,
        oldLoanRequests,
        ticketRequests,
        agents,
      };
    }
  );
}

export async function getCachedUnpaidOldLoanIndex() {
  return withMemCache(
    "unpaid-old-loans-index",
    120 * 1000,
    ["old-loans", "employees"],
    async () => {
      const rows = await db.oldLoan.findMany({
        where: { unpaidBalance: { gt: 0 } },
        select: {
          employeeId: true,
          payeeName: true,
          employee: { select: { fullName: true } },
        },
      });
      return rows.map((r) => ({
        employeeId: r.employeeId,
        payeeName: r.payeeName || "",
        employeeFullName: r.employee?.fullName || "",
      }));
    }
  );
}
