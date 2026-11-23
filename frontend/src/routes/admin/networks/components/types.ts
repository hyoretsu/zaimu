import type {
	GetCryptoNetworksReviewCatalogResponse,
	GetCryptoNetworksReviewProposalsResponse,
} from "@/lib/api";

export type AdminNetwork = GetCryptoNetworksReviewCatalogResponse[number];
export type NetworkProposal = GetCryptoNetworksReviewProposalsResponse[number];
