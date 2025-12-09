// src/types/index.ts

export interface Market {
  id: string;
  address: string;
  name?: string;
  chainId: number;
  expiry?: string;
  ptAddress?: string;
  ytAddress?: string;
  syAddress?: string;
  lastImpliedApy?: number;
}

export interface Alert {
  id: string;
  userId: string;
  channelId: string;
  guildId?: string;
  marketId: string;
  targetApy: number;
  alertType: "ACIMA" | "ABAIXO";
  isActive: boolean;
  market?: Market;
}

// Resposta da API Pendle /v1/markets/all
export interface PendleMarket {
  name: string;
  address: string;
  expiry: string;
  pt: string;
  yt: string;
  sy: string;
  chainId: number;
  details: {
    liquidity: number;
    impliedApy: number;
    underlyingApy: number;
    aggregatedApy: number;
  };
}

export interface PendleMarketsResponse {
  markets: PendleMarket[];
}
