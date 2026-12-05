from __future__ import annotations

import argparse
import json
import sys

from .ingest import ingest_datasets
from .models import Namespace, PipelineId
from .orchestrator import Orchestrator
from .retriever import DualModeRetriever
from .store import RAGStore


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="GMP 7-Pipeline RAG CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("ingest", help="Ingest datasets/gmp_datasets/ into RAGStore")
    sub.add_parser("manifest", help="Show ingestion manifest summary")

    q_parser = sub.add_parser("query", help="Run semantic RAG query")
    q_parser.add_argument("text", help="Query string")
    q_parser.add_argument("--top-k", type=int, default=5)

    p_parser = sub.add_parser("run", help="Run one of the 7 pipelines")
    p_parser.add_argument("pipeline", choices=[p.value for p in PipelineId])
    p_parser.add_argument("--inputs", default="{}", help="JSON string of pipeline inputs")

    args = parser.parse_args(argv)
    store = RAGStore()

    try:
        if args.cmd == "ingest":
            res = ingest_datasets(store=store)
            print(json.dumps(res, indent=2))
        elif args.cmd == "manifest":
            res = store.get_manifest_summary()
            print(json.dumps({"total_files": res["total_files"], "indexed": res["indexed"], "quarantined": res["quarantined"]}, indent=2))
        elif args.cmd == "query":
            retriever = DualModeRetriever(store)
            hits = retriever.semantic_search(
                query=args.text,
                namespaces=[
                    Namespace.REGULATORY_COMPENDIAL,
                    Namespace.FACTORY_MASTER_QMS,
                    Namespace.HISTORICAL_CASE_MEMORY,
                ],
                top_k=args.top_k,
            )
            print(json.dumps([{"citation": h.citation_tag(), "score": h.score, "excerpt": h.chunk.text[:200]} for h in hits], indent=2))
        elif args.cmd == "run":
            orch = Orchestrator(store)
            inputs = json.loads(args.inputs)
            res = orch.run_pipeline(PipelineId(args.pipeline), inputs)
            print(json.dumps(res, indent=2))
    finally:
        store.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
