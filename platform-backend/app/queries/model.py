from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Name = Annotated[str, Field(min_length=1, max_length=128)]
Function = Literal["count", "sum", "avg", "min", "max"]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, hide_input_in_errors=True)


class Aggregate(StrictModel):
    function: Function
    column: Name | None = None


class Filter(StrictModel):
    column: Name
    op: Literal["eq", "ne", "gt", "gte", "lt", "lte", "contains", "is_null", "not_null"]
    value: str | None = Field(None, max_length=500)


class Sort(StrictModel):
    column: Name
    direction: Literal["asc", "desc"] = "asc"


class Query(StrictModel):
    source_id: str = Field(pattern="^[a-f0-9]{32}$")
    schema_name: str = Field(default="", max_length=128)
    table: str = Field(default="", max_length=128)
    path: str = Field(default="", max_length=256)
    columns: list[Name] = Field(default_factory=list, max_length=50)
    aggregates: list[Aggregate] = Field(default_factory=list, max_length=12)
    group_by: list[Name] = Field(default_factory=list, max_length=12)
    filters: list[Filter] = Field(default_factory=list, max_length=20)
    sort: list[Sort] = Field(default_factory=list, max_length=10)
    sql_mode: bool = False
    limit: int = Field(default=100, ge=1, le=1000)

    @model_validator(mode="after")
    def valid_shape(self):
        if not (self.columns or self.aggregates or self.group_by):
            raise ValueError("Empty projection")
        if (self.group_by or self.aggregates) and not set(self.columns) <= set(self.group_by):
            raise ValueError("Ungrouped projection")
        for fields in (self.columns, self.group_by):
            if len(fields) != len(set(fields)):
                raise ValueError("Duplicate field")
        if any(not a.column and a.function != "count" for a in self.aggregates):
            raise ValueError("Missing field")
        return self


class Run(StrictModel):
    query: Query
    confirm_post: bool = False


class Save(StrictModel):
    name: str = Field(min_length=1, max_length=100)
    query: Query


class Refresh(StrictModel):
    limit: Annotated[int, Field(ge=1, le=200)] | Literal[1000] | None = None
    sortDirection: Literal["asc", "desc"] | None = None
    confirm_post: bool = False
    filters: list[Filter] = Field(default_factory=list, max_length=20)
    parameters: dict[Name, Annotated[str, Field(min_length=1, max_length=200)]] = Field(
        default_factory=dict, max_length=8
    )


class Options(StrictModel):
    kind: Literal["database", "question", "rest"]
    id: str = Field(pattern="^[a-f0-9]{32}$")
    field: Name
    schema_name: str = Field(default="", max_length=128)
    table: str = Field(default="", max_length=128)
    path: str = Field(default="", max_length=256)
