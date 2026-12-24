"""Archive obsolete policy data and preserve learning events."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "20261225_01"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "ai_request_traces" not in tables:
        op.create_table(
            "ai_request_traces",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("request_id", sa.String(length=64), nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=True),
            sa.Column("feature", sa.String(length=50), nullable=False),
            sa.Column("provider", sa.String(length=30), nullable=True),
            sa.Column("model", sa.String(length=100), nullable=True),
            sa.Column("prompt_version", sa.String(length=30), nullable=True),
            sa.Column("retrieval_duration_ms", sa.Float(), nullable=True),
            sa.Column("generation_duration_ms", sa.Float(), nullable=True),
            sa.Column("total_duration_ms", sa.Float(), nullable=True),
            sa.Column("input_tokens", sa.Integer(), nullable=True),
            sa.Column("output_tokens", sa.Integer(), nullable=True),
            sa.Column("validation_status", sa.String(length=20), nullable=False),
            sa.Column("error_category", sa.String(length=50), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.UniqueConstraint("request_id"),
        )
    tables = set(sa.inspect(bind).get_table_names())
    if "ai_evaluation_records" not in tables:
        op.create_table(
            "ai_evaluation_records",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("trace_id", sa.String(length=64), nullable=True),
            sa.Column("feature", sa.String(length=50), nullable=False),
            sa.Column("evaluation_type", sa.String(length=30), nullable=False),
            sa.Column("metrics", sa.JSON(), nullable=True),
            sa.Column("prompt_version", sa.String(length=30), nullable=True),
            sa.Column("benchmark", sa.String(length=100), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        )
    tables = set(sa.inspect(bind).get_table_names())
    if "skills" not in tables:
        op.create_table(
            "skills",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("name", sa.String(length=150), nullable=False),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("subject", sa.String(length=150), nullable=False),
            sa.Column("parent_skill_id", sa.Integer(), nullable=True),
            sa.Column("canonical_topic_id", sa.Integer(), nullable=True),
            sa.Column("difficulty_level", sa.String(length=20), nullable=True),
            sa.Column("level_metadata", sa.JSON(), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.UniqueConstraint("subject", "name", name="uq_skill_subject_name"),
        )
    tables = set(sa.inspect(bind).get_table_names())
    if "skill_prerequisites" not in tables:
        op.create_table(
            "skill_prerequisites",
            sa.Column("skill_id", sa.Integer(), nullable=False),
            sa.Column("prerequisite_skill_id", sa.Integer(), nullable=False),
            sa.PrimaryKeyConstraint("skill_id", "prerequisite_skill_id"),
        )
    if "question_skill_mappings" not in tables:
        op.create_table(
            "question_skill_mappings",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("question_id", sa.Integer(), nullable=False),
            sa.Column("skill_id", sa.Integer(), nullable=False),
            sa.Column("role", sa.String(length=20), nullable=False),
            sa.Column("mapping_status", sa.String(length=20), nullable=False),
            sa.Column("confidence", sa.Float(), nullable=True),
            sa.Column("cognitive_level", sa.String(length=30), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.UniqueConstraint("question_id", "skill_id", name="uq_question_skill"),
        )
    if "learner_skill_mastery" not in tables:
        op.create_table(
            "learner_skill_mastery",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("skill_id", sa.Integer(), nullable=False),
            sa.Column("mastery_probability", sa.Float(), nullable=False),
            sa.Column("p_init", sa.Float(), nullable=False),
            sa.Column("p_learn", sa.Float(), nullable=False),
            sa.Column("p_guess", sa.Float(), nullable=False),
            sa.Column("p_slip", sa.Float(), nullable=False),
            sa.Column("attempts", sa.Integer(), nullable=False),
            sa.Column("model_version", sa.String(length=30), nullable=False),
            sa.Column("last_update", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.UniqueConstraint("user_id", "skill_id", name="uq_learner_skill"),
        )
    if "mastery_updates" not in tables:
        op.create_table(
            "mastery_updates",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("skill_id", sa.Integer(), nullable=False),
            sa.Column("attempt_id", sa.Integer(), nullable=False),
            sa.Column("observed_correct", sa.Boolean(), nullable=False),
            sa.Column("prior_probability", sa.Float(), nullable=False),
            sa.Column("posterior_probability", sa.Float(), nullable=False),
            sa.Column("model_version", sa.String(length=30), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.UniqueConstraint("attempt_id", "skill_id", name="uq_attempt_skill_update"),
        )
    tables = set(sa.inspect(bind).get_table_names())
    if "questions" in tables:
        columns = {c["name"] for c in sa.inspect(bind).get_columns("questions")}
        with op.batch_alter_table("questions") as batch_op:
            if "primary_skill_id" not in columns:
                batch_op.add_column(sa.Column("primary_skill_id", sa.Integer(), nullable=True))
            if "secondary_skill_ids" not in columns:
                batch_op.add_column(sa.Column("secondary_skill_ids", sa.JSON(), nullable=True))
            if "cognitive_level" not in columns:
                batch_op.add_column(sa.Column("cognitive_level", sa.String(length=30), nullable=True))
            if "skill_mapping_status" not in columns:
                batch_op.add_column(sa.Column("skill_mapping_status", sa.String(length=20), nullable=False, server_default="pending_review"))

    tables = set(sa.inspect(bind).get_table_names())
    if "recommendation_history" not in tables:
        op.create_table(
            "recommendation_history",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("skill_id", sa.Integer(), nullable=True),
            sa.Column("recommendation_type", sa.String(length=30), nullable=False),
            sa.Column("topic", sa.String(length=150), nullable=False),
            sa.Column("reason", sa.Text(), nullable=False),
            sa.Column("score", sa.Float(), nullable=False),
            sa.Column("action_url", sa.String(length=300), nullable=True),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.Column("acted_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("subsequent_activity", sa.JSON(), nullable=True),
        )
    tables = set(sa.inspect(bind).get_table_names())
    if "rag_chunk_embeddings" not in tables:
        op.create_table(
            "rag_chunk_embeddings",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("chunk_id", sa.String(length=100), nullable=False),
            sa.Column("document_id", sa.String(length=100), nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("topic_room_id", sa.Integer(), nullable=False),
            sa.Column("text_hash", sa.String(length=64), nullable=False),
            sa.Column("corpus_version", sa.String(length=64), nullable=False),
            sa.Column("model_name", sa.String(length=150), nullable=False),
            sa.Column("model_version", sa.String(length=50), nullable=False),
            sa.Column("vector_dimension", sa.Integer(), nullable=False),
            sa.Column("vector", sa.JSON(), nullable=False),
            sa.Column("source", sa.String(length=300), nullable=False),
            sa.Column("section", sa.String(length=100), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.UniqueConstraint("chunk_id"),
        )
    tables = set(sa.inspect(bind).get_table_names())
    if "skill_revisions" not in tables:
        op.create_table(
            "skill_revisions",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("skill_id", sa.Integer(), nullable=False),
            sa.Column("event_key", sa.String(length=100), nullable=False),
            sa.Column("last_reviewed", sa.DateTime(timezone=True), nullable=True),
            sa.Column("next_review", sa.DateTime(timezone=True), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False),
            sa.Column("revision_attempts", sa.Integer(), nullable=False),
            sa.Column("previous_outcome", sa.String(length=20), nullable=True),
            sa.Column("algorithm_version", sa.String(length=30), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.UniqueConstraint("user_id", "skill_id", "event_key", name="uq_revision_event"),
        )
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("CREATE EXTENSION IF NOT EXISTS vector"))

    if "learner_memory" not in tables:
        op.create_table(
            "learner_memory",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("stats", sa.JSON(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.UniqueConstraint("user_id"),
        )

    if "user_rl_params" in tables:
        rows = bind.execute(sa.text("SELECT user_id, stats FROM user_rl_params")).fetchall()
        op.rename_table("user_rl_params", "user_rl_params_archive")
        for user_id, stats in rows:
            if isinstance(stats, str):
                import json
                try:
                    stats = json.loads(stats)
                except json.JSONDecodeError:
                    stats = {}
            existing = bind.execute(
                sa.text("SELECT id FROM learner_memory WHERE user_id = :user_id"),
                {"user_id": user_id},
            ).first()
            if existing:
                bind.execute(
                    sa.text("UPDATE learner_memory SET stats = :stats WHERE user_id = :user_id").bindparams(
                        sa.bindparam("stats", type_=sa.JSON())
                    ),
                    {"stats": stats, "user_id": user_id},
                )
            else:
                bind.execute(
                    sa.text("INSERT INTO learner_memory (user_id, stats) VALUES (:user_id, :stats)").bindparams(
                        sa.bindparam("stats", type_=sa.JSON())
                    ),
                    {"user_id": user_id, "stats": stats},
                )

    for old, archive in (
        ("rl_states", "rl_states_archive"),
        ("rl_experience_log", "rl_experience_log_archive"),
    ):
        tables = set(sa.inspect(bind).get_table_names())
        if old in tables:
            op.rename_table(old, archive)

    tables = set(sa.inspect(bind).get_table_names())
    tables = set(sa.inspect(bind).get_table_names())
    if "rl_events" in tables:
        if "learning_events" not in tables:
            op.rename_table("rl_events", "learning_events")
        else:
            # create_all() may have created the neutral table before this
            # migration. Merge legacy events before removing the legacy table.
            bind.execute(sa.text(
                "INSERT INTO learning_events "
                "(id, user_id, topic_room_id, topic, event_type, payload, reward_hint, created_at) "
                "SELECT id, user_id, topic_room_id, topic, event_type, payload, reward_hint, created_at "
                "FROM rl_events"
            ))
            op.drop_table("rl_events")

    tables = set(sa.inspect(bind).get_table_names())
    if "quiz_attempts" in tables:
        columns = {column["name"] for column in sa.inspect(bind).get_columns("quiz_attempts")}
        if "rl_recommended_difficulty" in columns:
            with op.batch_alter_table("quiz_attempts") as batch_op:
                batch_op.drop_column("rl_recommended_difficulty")


def downgrade() -> None:
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())
    if "skill_revisions" in tables:
        op.drop_table("skill_revisions")
    tables = set(sa.inspect(bind).get_table_names())
    if "skill_revisions" in tables:
        op.drop_table("skill_revisions")
    tables = set(sa.inspect(bind).get_table_names())
    if "rag_chunk_embeddings" in tables:
        op.drop_table("rag_chunk_embeddings")
    tables = set(sa.inspect(bind).get_table_names())
    if "recommendation_history" in tables:
        op.drop_table("recommendation_history")
    tables = set(sa.inspect(bind).get_table_names())
    for table in ("mastery_updates", "learner_skill_mastery", "question_skill_mappings", "skill_prerequisites", "skills"):
        if table in tables:
            op.drop_table(table)
    tables = set(sa.inspect(bind).get_table_names())
    if "questions" in tables:
        columns = {c["name"] for c in sa.inspect(bind).get_columns("questions")}
        with op.batch_alter_table("questions") as batch_op:
            for column in ("primary_skill_id", "secondary_skill_ids", "cognitive_level", "skill_mapping_status"):
                if column in columns:
                    batch_op.drop_column(column)
    tables = set(sa.inspect(bind).get_table_names())
    if "ai_evaluation_records" in tables:
        op.drop_table("ai_evaluation_records")
    tables = set(sa.inspect(bind).get_table_names())
    if "ai_request_traces" in tables:
        op.drop_table("ai_request_traces")
    tables = set(sa.inspect(bind).get_table_names())
    if "quiz_attempts" in tables:
        columns = {column["name"] for column in sa.inspect(bind).get_columns("quiz_attempts")}
        if "rl_recommended_difficulty" not in columns:
            with op.batch_alter_table("quiz_attempts") as batch_op:
                batch_op.add_column(sa.Column("rl_recommended_difficulty", sa.String(length=20), nullable=True))
    tables = set(sa.inspect(bind).get_table_names())
    if "learning_events" in tables:
        op.rename_table("learning_events", "rl_events")
    for archive, old in (
        ("rl_states_archive", "rl_states"),
        ("rl_experience_log_archive", "rl_experience_log"),
        ("user_rl_params_archive", "user_rl_params"),
    ):
        tables = set(sa.inspect(bind).get_table_names())
        if archive in tables:
            op.rename_table(archive, old)
    tables = set(sa.inspect(bind).get_table_names())
    if "learner_memory" in tables:
        op.drop_table("learner_memory")
