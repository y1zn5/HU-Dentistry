GRANT CONNECT ON DATABASE hu TO hu_runtime;
GRANT USAGE ON SCHEMA public TO hu_runtime;
GRANT SELECT, INSERT, UPDATE ON "Employee","Role","Certificate","Batch","Preset","Settings","Statistic" TO hu_runtime;
GRANT SELECT, INSERT ON "Event","Reference","Kind" TO hu_runtime;
