import crypto from "node:crypto";
import { Prisma, type Incident as PrismaIncident, type PrismaClient } from "@prisma/client";
import {
  INCIDENT_CATEGORIES,
  INCIDENT_URGENCIES,
  type CreateIncidentInput,
  type IncidentCategory,
  type IncidentEntity,
  type IncidentMetricsEntity,
  type IncidentSentiment,
  type IncidentUrgency,
  type SyncStatus,
  type UpdateSyncStateInput,
} from "../entities/incident.entity";

/**
 * Error domain ketika terjadi konflik constraint UNIQUE pada `message_id`
 * akibat dua request webhook identik masuk secara bersamaan (race condition).
 */
export class DuplicateMessageIdError extends Error {
  constructor(public readonly messageId: string) {
    super(`DUPLICATE_MESSAGE_ID:${messageId}`);
    this.name = "DuplicateMessageIdError";
  }
}

/**
 * Filter pencarian daftar insiden pada lapisan repository.
 */
export interface IncidentListFilter {
  urgency?: IncidentUrgency;
  category?: IncidentCategory;
  syncStatus?: "FAILED" | "SUCCESS" | "SKIPPED";
  search?: string;
}

/**
 * Hasil pencarian daftar insiden beserta metadata pagination.
 */
export interface PaginatedIncidentsResult {
  items: IncidentEntity[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/**
 * Kontrak repository untuk operasi persistensi insiden.
 * Memisahkan logika bisnis dari detail driver database agar mudah diuji.
 */
export interface IIncidentRepository {
  findByMessageId(messageId: string): Promise<IncidentEntity | null>;
  findById(id: string): Promise<IncidentEntity | null>;
  create(input: CreateIncidentInput): Promise<IncidentEntity>;
  findAll(filter?: IncidentListFilter): Promise<IncidentEntity[]>;
  findPaginated(
    filter: IncidentListFilter,
    page: number,
    limit: number,
  ): Promise<PaginatedIncidentsResult>;
  updateCategory(id: string, category: IncidentCategory): Promise<IncidentEntity | null>;
  updateSyncState(id: string, input: UpdateSyncStateInput): Promise<IncidentEntity | null>;
  getMetrics(): Promise<IncidentMetricsEntity>;
}

/**
 * Memetakan baris Prisma menjadi IncidentEntity domain.
 */
function mapPrismaRecord(record: PrismaIncident): IncidentEntity {
  return {
    id: record.id,
    messageId: record.messageId,
    senderPhone: record.senderPhone,
    customerName: record.customerName,
    messageText: record.messageText,
    imageUrl: record.imageUrl ?? null,
    receivedAt: record.receivedAt,
    rawPayload: (record.rawPayload ?? {}) as Record<string, unknown>,
    category: record.category as IncidentCategory,
    originalCategory: record.originalCategory as IncidentCategory,
    isCategoryOverridden: record.isCategoryOverridden,
    sentiment: record.sentiment as IncidentSentiment,
    urgency: record.urgency as IncidentUrgency,
    summary: record.summary,
    aiProviderUsed: record.aiProviderUsed,
    notionSyncStatus: record.notionSyncStatus as SyncStatus,
    notionTicketId: record.notionTicketId,
    notionLastError: record.notionLastError,
    notionRetryCount: record.notionRetryCount,
    whatsappSyncStatus: record.whatsappSyncStatus as SyncStatus,
    whatsappMessageRef: record.whatsappMessageRef,
    whatsappLastError: record.whatsappLastError,
    whatsappRetryCount: record.whatsappRetryCount,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/**
 * Membangun objek kondisi `where` Prisma dari IncidentListFilter.
 */
function buildPrismaWhere(filter: IncidentListFilter = {}): Prisma.IncidentWhereInput {
  const where: Prisma.IncidentWhereInput = {};

  if (filter.urgency) {
    where.urgency = filter.urgency;
  }
  if (filter.category) {
    where.category = filter.category;
  }
  if (filter.syncStatus === "FAILED") {
    where.OR = [{ notionSyncStatus: "FAILED" }, { whatsappSyncStatus: "FAILED" }];
  } else if (filter.syncStatus === "SUCCESS") {
    where.AND = [{ notionSyncStatus: "SUCCESS" }, { whatsappSyncStatus: "SUCCESS" }];
  } else if (filter.syncStatus === "SKIPPED") {
    where.AND = [{ notionSyncStatus: "SKIPPED" }, { whatsappSyncStatus: "SKIPPED" }];
  }
  if (filter.search) {
    const searchConditions: Prisma.IncidentWhereInput[] = [
      { messageId: { contains: filter.search, mode: "insensitive" } },
      { customerName: { contains: filter.search, mode: "insensitive" } },
      { senderPhone: { contains: filter.search, mode: "insensitive" } },
      { messageText: { contains: filter.search, mode: "insensitive" } },
      { summary: { contains: filter.search, mode: "insensitive" } },
      { category: { contains: filter.search, mode: "insensitive" } },
      { urgency: { contains: filter.search, mode: "insensitive" } },
      { notionTicketId: { contains: filter.search, mode: "insensitive" } },
      { whatsappMessageRef: { contains: filter.search, mode: "insensitive" } },
    ];
    if (where.OR) {
      where.AND = [...(Array.isArray(where.AND) ? where.AND : []), { OR: searchConditions }];
    } else {
      where.OR = searchConditions;
    }
  }

  return where;
}

/**
 * Menginisialisasi map distribusi kosong untuk seluruh enum kategori dan urgensi.
 */
function createEmptyDistributions(): {
  categoryDistribution: Record<IncidentCategory, number>;
  urgencyDistribution: Record<IncidentUrgency, number>;
} {
  const categoryDistribution = Object.fromEntries(
    INCIDENT_CATEGORIES.map((category) => [category, 0]),
  ) as Record<IncidentCategory, number>;

  const urgencyDistribution = Object.fromEntries(
    INCIDENT_URGENCIES.map((urgency) => [urgency, 0]),
  ) as Record<IncidentUrgency, number>;

  return { categoryDistribution, urgencyDistribution };
}

/**
 * Implementasi IIncidentRepository berbasis PostgreSQL melalui PrismaClient.
 * Menggunakan `skip`/`take` untuk pagination level database serta `groupBy`/`count` untuk metrik.
 */
export class PrismaIncidentRepository implements IIncidentRepository {
  constructor(private readonly db: PrismaClient) {}

  async findByMessageId(messageId: string): Promise<IncidentEntity | null> {
    const record = await this.db.incident.findUnique({ where: { messageId } });
    return record ? mapPrismaRecord(record) : null;
  }

  async findById(id: string): Promise<IncidentEntity | null> {
    const record = await this.db.incident.findUnique({ where: { id } });
    return record ? mapPrismaRecord(record) : null;
  }

  async create(input: CreateIncidentInput): Promise<IncidentEntity> {
    try {
      const record = await this.db.incident.create({
        data: {
          messageId: input.messageId,
          senderPhone: input.senderPhone,
          customerName: input.customerName,
          messageText: input.messageText,
          imageUrl: input.imageUrl ?? null,
          receivedAt: input.receivedAt,
          rawPayload: input.rawPayload as Prisma.InputJsonValue,
          category: input.category,
          originalCategory: input.originalCategory,
          sentiment: input.sentiment,
          urgency: input.urgency,
          summary: input.summary,
          aiProviderUsed: input.aiProviderUsed,
          notionSyncStatus: input.notionSyncStatus,
          whatsappSyncStatus: input.whatsappSyncStatus,
        },
      });
      return mapPrismaRecord(record);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new DuplicateMessageIdError(input.messageId);
      }
      throw err;
    }
  }

  async findAll(filter: IncidentListFilter = {}): Promise<IncidentEntity[]> {
    const where = buildPrismaWhere(filter);
    const records = await this.db.incident.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });
    return records.map(mapPrismaRecord);
  }

  async findPaginated(
    filter: IncidentListFilter,
    page: number,
    limit: number,
  ): Promise<PaginatedIncidentsResult> {
    const where = buildPrismaWhere(filter);
    const total = await this.db.incident.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(Math.max(1, page), totalPages);
    const skip = (safePage - 1) * limit;

    const records = await this.db.incident.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    });

    return {
      items: records.map(mapPrismaRecord),
      total,
      page: safePage,
      limit,
      totalPages,
    };
  }

  async updateCategory(id: string, category: IncidentCategory): Promise<IncidentEntity | null> {
    const existing = await this.db.incident.findUnique({ where: { id } });
    if (!existing) {
      return null;
    }

    const updated = await this.db.incident.update({
      where: { id },
      data: {
        category,
        isCategoryOverridden: category !== existing.originalCategory,
      },
    });
    return mapPrismaRecord(updated);
  }

  async updateSyncState(id: string, input: UpdateSyncStateInput): Promise<IncidentEntity | null> {
    const existing = await this.db.incident.findUnique({ where: { id } });
    if (!existing) {
      return null;
    }

    const updated = await this.db.incident.update({
      where: { id },
      data: input,
    });
    return mapPrismaRecord(updated);
  }

  /**
   * Menghitung metrik operasional langsung di PostgreSQL menggunakan `count` dan `groupBy`
   * tanpa memuat seluruh baris tabel ke memori aplikasi.
   */
  async getMetrics(): Promise<IncidentMetricsEntity> {
    const [totalMessages, highCriticalCount, failedSyncCount, categoryGroups, urgencyGroups] =
      await Promise.all([
        this.db.incident.count(),
        this.db.incident.count({
          where: { urgency: { in: ["High", "Critical"] } },
        }),
        this.db.incident.count({
          where: { OR: [{ notionSyncStatus: "FAILED" }, { whatsappSyncStatus: "FAILED" }] },
        }),
        this.db.incident.groupBy({
          by: ["category"],
          _count: { _all: true },
        }),
        this.db.incident.groupBy({
          by: ["urgency"],
          _count: { _all: true },
        }),
      ]);

    const { categoryDistribution, urgencyDistribution } = createEmptyDistributions();

    for (const group of categoryGroups) {
      const key = group.category as IncidentCategory;
      if (key in categoryDistribution) {
        categoryDistribution[key] = group._count._all;
      }
    }

    for (const group of urgencyGroups) {
      const key = group.urgency as IncidentUrgency;
      if (key in urgencyDistribution) {
        urgencyDistribution[key] = group._count._all;
      }
    }

    return {
      totalMessages,
      highCriticalCount,
      failedSyncCount,
      categoryDistribution,
      urgencyDistribution,
    };
  }
}

/**
 * Implementasi IIncidentRepository berbasis memori untuk pengujian otomatis
 * tanpa bergantung pada server PostgreSQL aktif.
 */
export class InMemoryIncidentRepository implements IIncidentRepository {
  private readonly store = new Map<string, IncidentEntity>();

  async findByMessageId(messageId: string): Promise<IncidentEntity | null> {
    for (const item of this.store.values()) {
      if (item.messageId === messageId) {
        return { ...item };
      }
    }
    return null;
  }

  async findById(id: string): Promise<IncidentEntity | null> {
    const found = this.store.get(id);
    return found ? { ...found } : null;
  }

  async create(input: CreateIncidentInput): Promise<IncidentEntity> {
    const existing = await this.findByMessageId(input.messageId);
    if (existing) {
      throw new DuplicateMessageIdError(input.messageId);
    }

    const now = new Date();
    const entity: IncidentEntity = {
      id: `inc_${crypto.randomBytes(6).toString("hex")}`,
      messageId: input.messageId,
      senderPhone: input.senderPhone,
      customerName: input.customerName,
      messageText: input.messageText,
      imageUrl: input.imageUrl ?? null,
      receivedAt: input.receivedAt,
      rawPayload: input.rawPayload,
      category: input.category,
      originalCategory: input.originalCategory,
      isCategoryOverridden: false,
      sentiment: input.sentiment,
      urgency: input.urgency,
      summary: input.summary,
      aiProviderUsed: input.aiProviderUsed,
      notionSyncStatus: input.notionSyncStatus,
      notionTicketId: null,
      notionLastError: null,
      notionRetryCount: 0,
      whatsappSyncStatus: input.whatsappSyncStatus,
      whatsappMessageRef: null,
      whatsappLastError: null,
      whatsappRetryCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    this.store.set(entity.id, entity);
    return { ...entity };
  }

  async findAll(filter: IncidentListFilter = {}): Promise<IncidentEntity[]> {
    const searchLower = filter.search?.toLowerCase();
    return Array.from(this.store.values())
      .filter((item) => {
        if (filter.urgency && item.urgency !== filter.urgency) return false;
        if (filter.category && item.category !== filter.category) return false;
        if (filter.syncStatus === "FAILED") {
          if (item.notionSyncStatus !== "FAILED" && item.whatsappSyncStatus !== "FAILED") {
            return false;
          }
        } else if (filter.syncStatus === "SUCCESS") {
          if (item.notionSyncStatus !== "SUCCESS" || item.whatsappSyncStatus !== "SUCCESS") {
            return false;
          }
        } else if (filter.syncStatus === "SKIPPED") {
          if (item.notionSyncStatus !== "SKIPPED" || item.whatsappSyncStatus !== "SKIPPED") {
            return false;
          }
        }
        if (searchLower) {
          const haystack = `${item.messageId} ${item.customerName} ${item.senderPhone} ${item.messageText} ${item.summary} ${item.category} ${item.urgency} ${item.notionTicketId ?? ""} ${item.whatsappMessageRef ?? ""}`.toLowerCase();
          if (!haystack.includes(searchLower)) return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((item) => ({ ...item }));
  }

  async findPaginated(
    filter: IncidentListFilter,
    page: number,
    limit: number,
  ): Promise<PaginatedIncidentsResult> {
    const allMatching = await this.findAll(filter);
    const total = allMatching.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(Math.max(1, page), totalPages);
    const start = (safePage - 1) * limit;

    return {
      items: allMatching.slice(start, start + limit),
      total,
      page: safePage,
      limit,
      totalPages,
    };
  }

  async updateCategory(id: string, category: IncidentCategory): Promise<IncidentEntity | null> {
    const existing = this.store.get(id);
    if (!existing) return null;

    const updated: IncidentEntity = {
      ...existing,
      category,
      isCategoryOverridden: category !== existing.originalCategory,
      updatedAt: new Date(),
    };
    this.store.set(id, updated);
    return { ...updated };
  }

  async updateSyncState(id: string, input: UpdateSyncStateInput): Promise<IncidentEntity | null> {
    const existing = this.store.get(id);
    if (!existing) return null;

    const updated: IncidentEntity = {
      ...existing,
      ...input,
      updatedAt: new Date(),
    };
    this.store.set(id, updated);
    return { ...updated };
  }

  async getMetrics(): Promise<IncidentMetricsEntity> {
    const items = Array.from(this.store.values());
    const { categoryDistribution, urgencyDistribution } = createEmptyDistributions();
    let highCriticalCount = 0;
    let failedSyncCount = 0;

    for (const item of items) {
      categoryDistribution[item.category] = (categoryDistribution[item.category] ?? 0) + 1;
      urgencyDistribution[item.urgency] = (urgencyDistribution[item.urgency] ?? 0) + 1;
      if (item.urgency === "High" || item.urgency === "Critical") {
        highCriticalCount += 1;
      }
      if (item.notionSyncStatus === "FAILED" || item.whatsappSyncStatus === "FAILED") {
        failedSyncCount += 1;
      }
    }

    return {
      totalMessages: items.length,
      highCriticalCount,
      failedSyncCount,
      categoryDistribution,
      urgencyDistribution,
    };
  }
}
