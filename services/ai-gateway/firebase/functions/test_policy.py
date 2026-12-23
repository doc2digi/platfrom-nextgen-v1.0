import unittest
from policy import rank,quota_allowed
class Test(unittest.TestCase):
 def test_rank(self): self.assertEqual([i for i,s in rank([1,0],[[0,1],[1,0],[-1,0]])],[1,0,2])
 def test_quota(self):
  self.assertTrue(quota_allowed(19,499,1,20,500)); self.assertFalse(quota_allowed(20,499,1,20,500)); self.assertFalse(quota_allowed(0,500,1,20,500))
 def test_shape(self):
  with self.assertRaises(ValueError): rank([1,2],[[1]])
if __name__=='__main__': unittest.main()
