describe('FoldersService', () => {
  describe('move', () => {
    it('should reject moving to a deleted target folder', async () => { /* findOne → null → NotFoundException */ });
    it('should reject moving to itself', async () => {});
    it('should reject moving to a descendant', async () => {});
    it('should move to root when newParentId is null', async () => {});
    it('should throw NotFound when conditional update affects 0 rows (concurrent delete)', async () => {});
  });

  describe('delete (atomic transaction)', () => {
    it('should commit when folder is empty（计数重查在 BEGIN 后、UPDATE 前）', async () => {
      // 断言 SQL 序列：BEGIN → SELECT folder → SELECT COUNT folders → SELECT COUNT files → UPDATE → COMMIT
    });
    it('should rollback when folder has subfolders（无 UPDATE 发出）', async () => {});
    it('should rollback when folder has non-deleted files', async () => {});
    it('should throw Conflict when conditional UPDATE affects 0 rows', async () => {});
  });
});
