"""Loader options that keep large columns out of queries that don't show them.

Every byte read counts against Supabase's monthly egress allowance. A full paper
row is about 4KB, mostly its abstract and AI summary, while a list shows 280
characters of the abstract and whether a summary exists.
"""

from sqlalchemy.orm import defer, joinedload, lazyload, load_only, selectinload

from src.models import Author, Model, Paper, PaperAuthor, Repository, ResearchCategory

PAPER_LIST = (
    defer(Paper.abstract),
    defer(Paper.ai_summary),
    joinedload(Paper.primary_category).load_only(
        ResearchCategory.slug, ResearchCategory.name, ResearchCategory.color_hex
    ),
    selectinload(Paper.authors).load_only(PaperAuthor.position).selectinload(PaperAuthor.author).load_only(Author.name),
)
MODEL_LIST = (defer(Model.ai_summary), defer(Model.tags), defer(Model.description))
REPO_LIST = (defer(Repository.ai_summary), defer(Repository.topics))


def paper_columns(*columns):
    """Options that load only `columns` of each paper, without its category."""
    return load_only(*columns), lazyload(Paper.primary_category)
